"""FitAI FastAPI backend (PDF §4 stack: React/TS · FastAPI · PostgreSQL · JWT · WebSocket).

PostgreSQL is the system of record (SQLAlchemy models in app/models.py) —
auth, CRUD and image storage are all served by this API.

    Auth        POST /api/v1/auth/signup|login, GET /api/v1/auth/me
    Profile     GET|PUT /api/v1/profiles/me, PUT /api/v1/profiles/me/targets
    Foods       GET /api/v1/foods?q=            (local curated DB, seeded)
    Food logs   POST|GET|DELETE /api/v1/food-logs, POST /{id}/image, GET /uploads/*
    Plans       POST|GET /api/v1/nutrition-plans, /api/v1/workout-plans (+active)
    Workouts    POST|GET /api/v1/workout-completions
    Progress    GET|PUT /api/v1/progress-logs   (upsert by date)
    Chat        /api/v1/chat/sessions (+messages), WS /api/v1/coach/ws
    Nutrition   POST /api/v1/nutrition/calculate
    USDA        GET /api/v1/foods/usda/search, POST .../resolve
    Vision      POST /api/v1/vision/quality|recognize

Run: uvicorn app.main:app --reload --port 8000   (from backend/)
Full stack: docker compose up   (PostgreSQL + backend, from repo root)
"""
from __future__ import annotations

import asyncio
import uuid
import os
from datetime import date, timedelta
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .calculator import compute_all_metrics
from .coach import coach_reply, stream_gemini
from .config import REPO_DIR, get_settings
from .cv import analyze_quality
from .db import check_database, get_db, init_db, serialize
from .models import (
    ChatMessage,
    ChatSession,
    FoodItem,
    FoodLog,
    NutritionPlan,
    Profile,
    ProgressLog,
    User,
    WorkoutCompletion,
    WorkoutPlan,
)
from .recognizer import model_loaded, recognize
from .schemas import (
    ChatMessageCreate,
    ChatSessionCreate,
    CoachChatRequest,
    ComputedMetrics,
    FoodLogCreate,
    LoginRequest,
    NutritionPlanCreate,
    ProfileInput,
    ProfileTargetsUpdate,
    ProgressLogUpsert,
    SignupRequest,
    TokenOut,
    UsdaFood,
    UsdaResolveRequest,
    UsdaResolvedEntry,
    UserOut,
    WorkoutCompletionCreate,
    WorkoutPlanCreate,
)
from .security import create_access_token, get_current_user, hash_password, verify_password, verify_token
from .usda import UsdaNotConfigured, resolve_names, search_foods

settings = get_settings()
# Built SPA (npm run build). When present, FastAPI serves the whole app from one origin.
STATIC_DIR = Path(os.getenv("STATIC_DIR", str(REPO_DIR / "dist"))).resolve()
SPA_INDEX = STATIC_DIR / "index.html"
# Paths owned by the backend that must never fall through to the SPA route.
SPA_RESERVED = ("api/", "uploads/", "docs", "redoc", "openapi.json")

app = FastAPI(title=settings.app_name, version=settings.version)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


Path(settings.uploads_dir).mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.uploads_dir), name="uploads")


@app.on_event("startup")
def _startup() -> None:
    init_db()


# ------------------------------------------------------------------ helpers --
def _parse_date(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(422, f"Invalid date (expected YYYY-MM-DD): {value}") from exc


def _owned(db: Session, model, row_id: str, user: User):
    row = db.get(model, row_id)
    if row is None or getattr(row, "user_id", None) != user.id:
        raise HTTPException(404, "Not found")
    return row


def _food_log_out(row: FoodLog) -> dict:
    data = serialize(row)
    data["image_url"] = f"/uploads/{row.image_path}" if row.image_path else None
    return data


# ------------------------------------------------------------------- health --
def health_payload() -> dict:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.version,
        "database": check_database(),
        "auth_disabled": settings.auth_disabled,
        "usda_configured": settings.usda_configured,
        "food_model_loaded": model_loaded(),
        "ml_model_path": settings.ml_model_path,
    }


@app.get("/")
def root():
    if SPA_INDEX.is_file():
        return FileResponse(SPA_INDEX)
    return {"service": settings.app_name, "version": settings.version, "docs": "/docs"}


@app.get("/health")
@app.get("/api/v1/health")
def health() -> dict:
    return health_payload()


# --------------------------------------------------------------------- auth --
@app.post("/api/v1/auth/signup", response_model=TokenOut, status_code=201)
def signup(body: SignupRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == body.email.lower()).one_or_none()
    if existing:
        raise HTTPException(409, "This email is already registered")
    user = User(email=body.email.lower(), password_hash=hash_password(body.password), full_name=body.full_name)
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenOut(access_token=create_access_token(user), user=UserOut(id=user.id, email=user.email, full_name=user.full_name))


@app.post("/api/v1/auth/login", response_model=TokenOut)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email.lower()).one_or_none()
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Invalid login credentials")
    return TokenOut(access_token=create_access_token(user), user=UserOut(id=user.id, email=user.email, full_name=user.full_name))


@app.get("/api/v1/auth/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return UserOut(id=user.id, email=user.email, full_name=user.full_name)


# ------------------------------------------------------------------ profile --
@app.get("/api/v1/profiles/me")
def get_my_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(Profile).filter(Profile.user_id == user.id).one_or_none()
    if profile is None:
        raise HTTPException(404, "Profile not created yet")
    return serialize(profile)


@app.put("/api/v1/profiles/me")
def upsert_my_profile(body: ProfileInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    metrics = compute_all_metrics(body)  # server is authoritative for targets
    values = {**body.model_dump(), **metrics.model_dump(), "onboarding_completed": True}
    profile = db.query(Profile).filter(Profile.user_id == user.id).one_or_none()
    if profile is None:
        profile = Profile(user_id=user.id, **values)
        db.add(profile)
    else:
        for key, value in values.items():
            setattr(profile, key, value)
    db.commit()
    db.refresh(profile)
    return serialize(profile)


@app.put("/api/v1/profiles/me/targets")
def update_my_targets(body: ProfileTargetsUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(Profile).filter(Profile.user_id == user.id).one_or_none()
    if profile is None:
        raise HTTPException(404, "Profile not created yet")
    profile.target_calories = body.target_calories
    profile.target_protein_g = body.target_protein_g
    profile.target_carbs_g = body.target_carbs_g
    profile.target_fat_g = body.target_fat_g
    db.commit()
    db.refresh(profile)
    return serialize(profile)


# ---------------------------------------------------------------- calculator --
@app.post("/api/v1/nutrition/calculate", response_model=ComputedMetrics)
def calculate(inp: ProfileInput, _user: User = Depends(get_current_user)) -> ComputedMetrics:
    return compute_all_metrics(inp)


# --------------------------------------------------------------------- foods --
@app.get("/api/v1/foods")
def list_foods(q: str = "", limit: int = 200, _user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(FoodItem).order_by(FoodItem.name_en).all()
    if q.strip():
        needle = q.strip().lower()
        rows = [
            r for r in rows
            if needle in r.name_en.lower() or needle in r.name_fa.lower()
            or needle in " ".join(r.aliases or []).lower()
        ]
    return [serialize(r) for r in rows[: max(1, min(limit, 500))]]


# ----------------------------------------------------------------- food logs --
@app.post("/api/v1/food-logs", status_code=201)
def create_food_log(body: FoodLogCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = [it.model_dump() for it in body.items]
    row = FoodLog(
        user_id=user.id,
        logged_date=_parse_date(body.logged_date),
        meal_type=body.meal_type,
        opencv_quality_meta=body.opencv_quality_meta,
        items=items,
        total_calories=sum(i["calories"] for i in items),
        total_protein_g=sum(i["protein_g"] for i in items),
        total_carbs_g=sum(i["carbs_g"] for i in items),
        total_fat_g=sum(i["fat_g"] for i in items),
        notes=body.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _food_log_out(row)


@app.post("/api/v1/food-logs/{log_id}/image")
async def upload_food_log_image(log_id: str, file: UploadFile = File(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = _owned(db, FoodLog, log_id, user)
    data = await file.read()
    if not data or len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Image must be under 10 MB")
    filename = f"{row.user_id}/{uuid.uuid4()}.jpg"
    target = Path(settings.uploads_dir) / filename
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    row.image_path = filename
    db.commit()
    db.refresh(row)
    return _food_log_out(row)


@app.get("/api/v1/food-logs")
def list_food_logs(date_: str | None = Query(default=None, alias="date"), from_: str | None = Query(default=None, alias="from"),
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(FoodLog).where(FoodLog.user_id == user.id)
    if date_:
        stmt = stmt.where(FoodLog.logged_date == _parse_date(date_)).order_by(FoodLog.created_at.asc())
    elif from_:
        stmt = stmt.where(FoodLog.logged_date >= _parse_date(from_)).order_by(FoodLog.logged_date.asc())
    else:
        stmt = stmt.order_by(FoodLog.logged_date.desc()).limit(200)
    return [_food_log_out(r) for r in db.execute(stmt).scalars().all()]


@app.delete("/api/v1/food-logs/{log_id}")
def delete_food_log(log_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = _owned(db, FoodLog, log_id, user)
    if row.image_path:
        try:
            (Path(settings.uploads_dir) / row.image_path).unlink(missing_ok=True)
        except OSError:
            pass
    db.delete(row)
    db.commit()
    return {"deleted": True}


# --------------------------------------------------------------------- plans --
def _next_version(db: Session, model, user_id: str) -> int:
    current = db.query(func.max(model.version)).filter(model.user_id == user_id).scalar()
    return int(current or 0) + 1


@app.post("/api/v1/nutrition-plans", status_code=201)
def create_nutrition_plan(body: NutritionPlanCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(NutritionPlan).filter(NutritionPlan.user_id == user.id).update({"is_active": False})
    row = NutritionPlan(user_id=user.id, version=_next_version(db, NutritionPlan, user.id), is_active=True, **body.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return serialize(row)


@app.get("/api/v1/nutrition-plans")
def list_nutrition_plans(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(NutritionPlan).filter(NutritionPlan.user_id == user.id).order_by(NutritionPlan.version.desc()).all()
    return [serialize(r) for r in rows]


@app.get("/api/v1/nutrition-plans/active")
def active_nutrition_plan(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = (
        db.query(NutritionPlan)
        .filter(NutritionPlan.user_id == user.id, NutritionPlan.is_active.is_(True))
        .order_by(NutritionPlan.version.desc())
        .first()
    )
    if row is None:
        raise HTTPException(404, "No active nutrition plan")
    return serialize(row)


@app.post("/api/v1/workout-plans", status_code=201)
def create_workout_plan(body: WorkoutPlanCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(WorkoutPlan).filter(WorkoutPlan.user_id == user.id).update({"is_active": False})
    row = WorkoutPlan(user_id=user.id, version=_next_version(db, WorkoutPlan, user.id), is_active=True, **body.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return serialize(row)


@app.get("/api/v1/workout-plans")
def list_workout_plans(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(WorkoutPlan).filter(WorkoutPlan.user_id == user.id).order_by(WorkoutPlan.version.desc()).all()
    return [serialize(r) for r in rows]


@app.get("/api/v1/workout-plans/active")
def active_workout_plan(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = (
        db.query(WorkoutPlan)
        .filter(WorkoutPlan.user_id == user.id, WorkoutPlan.is_active.is_(True))
        .order_by(WorkoutPlan.version.desc())
        .first()
    )
    if row is None:
        raise HTTPException(404, "No active workout plan")
    return serialize(row)


@app.post("/api/v1/workout-completions", status_code=201)
def create_workout_completion(body: WorkoutCompletionCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = WorkoutCompletion(user_id=user.id, completed_date=_parse_date(body.completed_date), **body.model_dump(exclude={"completed_date"}))
    db.add(row)
    db.commit()
    db.refresh(row)
    return serialize(row)


@app.get("/api/v1/workout-completions")
def list_workout_completions(days: int = 30, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    since = date.today() - timedelta(days=days)
    rows = (
        db.query(WorkoutCompletion)
        .filter(WorkoutCompletion.user_id == user.id, WorkoutCompletion.completed_date >= since)
        .order_by(WorkoutCompletion.completed_date.desc())
        .all()
    )
    return [serialize(r) for r in rows]


# ------------------------------------------------------------------ progress --
@app.get("/api/v1/progress-logs")
def list_progress_logs(days: int = 30, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    since = date.today() - timedelta(days=days)
    rows = (
        db.query(ProgressLog)
        .filter(ProgressLog.user_id == user.id, ProgressLog.logged_date >= since)
        .order_by(ProgressLog.logged_date.asc())
        .all()
    )
    return [serialize(r) for r in rows]


@app.put("/api/v1/progress-logs")
def upsert_progress_log(body: ProgressLogUpsert, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    logged = _parse_date(body.logged_date)
    provided = body.model_dump(exclude_unset=True)  # merge: only touch sent fields
    row = (
        db.query(ProgressLog)
        .filter(ProgressLog.user_id == user.id, ProgressLog.logged_date == logged)
        .one_or_none()
    )
    if row is None:
        row = ProgressLog(user_id=user.id, logged_date=logged, **{k: v for k, v in provided.items() if k != "logged_date"})
        db.add(row)
    else:
        for key, value in provided.items():
            if key != "logged_date":
                setattr(row, key, value)
    db.commit()
    db.refresh(row)
    return serialize(row)


# ---------------------------------------------------------------------- chat --
@app.get("/api/v1/chat/sessions")
def list_sessions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ChatSession).filter(ChatSession.user_id == user.id).order_by(ChatSession.created_at.desc()).all()
    return [serialize(r) for r in rows]


@app.post("/api/v1/chat/sessions", status_code=201)
def create_session(body: ChatSessionCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = ChatSession(user_id=user.id, title=body.title, language=body.language)
    db.add(row)
    db.commit()
    db.refresh(row)
    return serialize(row)


@app.delete("/api/v1/chat/sessions/{session_id}")
def delete_session(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = _owned(db, ChatSession, session_id, user)
    db.query(ChatMessage).filter(ChatMessage.session_id == row.id).delete()
    db.delete(row)
    db.commit()
    return {"deleted": True}


@app.get("/api/v1/chat/sessions/{session_id}/messages")
def list_messages(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _owned(db, ChatSession, session_id, user)
    rows = db.query(ChatMessage).filter(ChatMessage.session_id == session_id).order_by(ChatMessage.created_at.asc()).all()
    return [serialize(r) for r in rows]


@app.post("/api/v1/chat/sessions/{session_id}/messages", status_code=201)
def create_message(session_id: str, body: ChatMessageCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _owned(db, ChatSession, session_id, user)
    row = ChatMessage(session_id=session_id, role=body.role, content=body.content)
    db.add(row)
    db.commit()
    db.refresh(row)
    return serialize(row)


# ----------------------------------------------------------------------- USDA --
@app.get("/api/v1/foods/usda/search", response_model=list[UsdaFood])
async def usda_search(q: str = Query(min_length=1), page_size: int = 5, _user: User = Depends(get_current_user)):
    try:
        return await search_foods(q, page_size=page_size)
    except UsdaNotConfigured as exc:
        raise HTTPException(503, str(exc)) from exc


@app.post("/api/v1/foods/usda/resolve", response_model=list[UsdaResolvedEntry])
async def usda_resolve(req: UsdaResolveRequest, _user: User = Depends(get_current_user)):
    if not settings.usda_configured:
        raise HTTPException(503, "USDA_FDC_API_KEY is not configured on the server")
    resolved = await resolve_names(req.names)
    return [UsdaResolvedEntry(query=name, found=food is not None, food=food) for name, food in resolved]


# ---------------------------------------------------------------------- vision --
async def _read_upload(file: UploadFile) -> bytes:
    data = await file.read()
    if not data:
        raise HTTPException(400, "Empty image upload")
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Image must be under 10 MB")
    return data


@app.post("/api/v1/vision/quality")
async def vision_quality(file: UploadFile = File(...), _user: User = Depends(get_current_user)):
    data = await _read_upload(file)
    try:
        return analyze_quality(data)
    except Exception as exc:
        raise HTTPException(422, "Could not decode image") from exc


@app.post("/api/v1/vision/recognize")
async def vision_recognize(
    file: UploadFile = File(...),
    hint: str = Form(""),
    _user: User = Depends(get_current_user),
):
    data = await _read_upload(file)
    try:
        result = recognize(data)
    except Exception as exc:
        raise HTTPException(422, "Could not decode image") from exc
    usda = None
    if settings.usda_configured:
        try:
            matches = await search_foods(result["label"].replace("_", " "), page_size=1)
            usda = matches[0].model_dump() if matches else None
        except Exception:
            usda = None
    return {**result, "hint_used": bool(hint.strip()), "usda": usda}


# ------------------------------------------------------------------------ coach WS --
@app.websocket("/api/v1/coach/ws")
async def coach_ws(ws: WebSocket):
    token = ws.query_params.get("token")
    try:
        verify_token(token)
    except HTTPException:
        await ws.close(code=1008, reason="unauthorized")
        return
    await ws.accept()
    try:
        while True:
            payload = await ws.receive_json()
            if payload.get("type") == "ping":
                await ws.send_json({"type": "pong"})
                continue
            req = CoachChatRequest(messages=payload.get("messages", []), context=payload.get("context", {}))
            yielded = False
            if settings.gemini_api_key:
                gen = stream_gemini(req.messages, req.context)
                try:
                    first_token = await asyncio.wait_for(gen.__anext__(), timeout=8)
                    await ws.send_json({"type": "token", "content": first_token})
                    yielded = True
                    async for token in gen:
                        await ws.send_json({"type": "token", "content": token})
                except Exception:
                    if yielded:
                        await ws.send_json({"type": "done"})
                        continue
                    # nothing streamed yet: fall through to the rule coach
            if not yielded:
                reply = coach_reply(req.messages, req.context)
                first = True
                for word in reply.split(" "):
                    if word:
                        await ws.send_json({"type": "token", "content": ("" if first else " ") + word})
                        first = False
                    await asyncio.sleep(0.01)
            await ws.send_json({"type": "done"})
    except WebSocketDisconnect:
        return


# --------------------------------------------------- SPA fallback (production) --
# Registered last so every API route, /health, /uploads and the coach WebSocket
# above take precedence. Unknown non-API GETs get static files or index.html
# so client-side routes (/coach, /report, …) deep-link correctly.
if SPA_INDEX.is_file():
    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        if full_path.startswith(SPA_RESERVED):
            raise HTTPException(404, "Not found")
        candidate = (STATIC_DIR / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(STATIC_DIR):
            return FileResponse(candidate)
        if full_path.startswith("assets/"):
            raise HTTPException(404, "Not found")
        return FileResponse(SPA_INDEX)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000)
