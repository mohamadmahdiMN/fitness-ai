"""Seed PostgreSQL: curated food_items (db/seed_foods.sql) + the demo account.

    python scripts/seed.py            (from backend/, DATABASE_URL set)

Safe to re-run: foods use ON CONFLICT DO NOTHING; the demo user/profile/logs
are created only when missing. The demo credentials match the "Fill Demo
Account" button in the UI: demo@fitai.local / FitAI-Demo-2026!x
"""
from __future__ import annotations

import os
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.calculator import compute_all_metrics  # noqa: E402
from app.db import get_engine, get_session_factory, init_db  # noqa: E402
from app.models import FoodItem, FoodLog, Profile, ProgressLog, User  # noqa: E402
from app.schemas import ProfileInput  # noqa: E402
from app.security import hash_password  # noqa: E402

DEMO_EMAIL = "demo@fitai.local"
DEMO_PASSWORD = "FitAI-Demo-2026!x"


def _seed_foods_sql_path() -> Path:
    candidates = [
        os.getenv("SEED_FOODS_SQL", ""),
        str(Path(__file__).resolve().parents[2] / "db" / "seed_foods.sql"),
        "/seed/seed_foods.sql",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return Path(candidate)
    raise FileNotFoundError("seed_foods.sql not found (set SEED_FOODS_SQL)")


def _statements(sql: str) -> list[str]:
    import re

    sql = re.sub(r"/\*.*?\*/", "", sql, flags=re.S)  # drop header block comment
    statements, buffer = [], []
    for line in sql.splitlines():
        if line.strip().startswith("--"):
            continue
        buffer.append(line)
        if line.rstrip().endswith(";"):
            statements.append("\n".join(buffer))
            buffer = []
    return [
        s.strip() for s in statements
        if s.strip().upper().startswith(("CREATE UNIQUE INDEX", "INSERT INTO"))
    ]


def _split_top_level(text_: str) -> list[str]:
    """Split on commas that are outside single-quoted strings and parentheses."""
    parts, buf, depth, in_str = [], [], 0, False
    i = 0
    while i < len(text_):
        ch = text_[i]
        if in_str:
            buf.append(ch)
            if ch == "'":
                if i + 1 < len(text_) and text_[i + 1] == "'":  # '' escape
                    buf.append("'")
                    i += 1
                else:
                    in_str = False
        elif ch == "'":
            in_str = True
            buf.append(ch)
        elif ch == "(":
            depth += 1
            buf.append(ch)
        elif ch == ")":
            depth -= 1
            buf.append(ch)
        elif ch == "," and depth == 0:
            parts.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
        i += 1
    if buf:
        parts.append("".join(buf).strip())
    return parts


def _literal(token: str):
    import json as _json

    token = token.strip()
    if token.upper() == "NULL":
        return None
    if token.startswith("'") and token.endswith("'"):
        value = token[1:-1].replace("''", "'")
        if value.startswith("[") or value.startswith("{"):
            try:
                return _json.loads(value)
            except ValueError:
                return value
        return value
    try:
        return int(token)
    except ValueError:
        return float(token)


def parse_food_rows(sql: str) -> list[dict]:
    """Parse the INSERT INTO food_items (...) VALUES (...) ON CONFLICT block."""
    import re

    sql = re.sub(r"/\*.*?\*/", "", sql, flags=re.S)
    sql = "\n".join(line for line in sql.splitlines() if not line.strip().startswith("--"))
    header = re.search(r"INSERT\s+INTO\s+food_items\s*\(([^)]*)\)", sql, re.I | re.S)
    values_match = re.search(r"VALUES(.*?)ON\s+CONFLICT", sql, re.I | re.S)
    if not header or not values_match:
        raise ValueError("seed_foods.sql: INSERT block not found")
    columns = [c.strip() for c in header.group(1).split(",")]
    body = values_match.group(1).strip()
    rows = []
    i = 0
    while i < len(body):
        if body[i] != "(":
            i += 1
            continue
        depth, in_str, start = 0, False, i
        while i < len(body):
            ch = body[i]
            if in_str:
                if ch == "'":
                    if i + 1 < len(body) and body[i + 1] == "'":
                        i += 1
                    else:
                        in_str = False
            elif ch == "'":
                in_str = True
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0:
                    break
            i += 1
        fields = _split_top_level(body[start + 1:i])
        if len(fields) == len(columns):
            rows.append({col: _literal(tok) for col, tok in zip(columns, fields)})
        i += 1
    return rows


def seed_foods() -> int:
    if get_engine() is None:
        raise SystemExit("DATABASE_URL is not configured")
    rows = parse_food_rows(_seed_foods_sql_path().read_text(encoding="utf-8"))
    with get_session_factory()() as db:
        existing = {name for (name,) in db.query(FoodItem.name_en).all()}
        for row in rows:
            if row["name_en"] not in existing:
                db.add(FoodItem(**row))
        db.commit()
        return db.query(FoodItem).count()


def seed_demo_user() -> User:
    session_factory = get_session_factory()
    with session_factory() as db:
        user = db.query(User).filter(User.email == DEMO_EMAIL).one_or_none()
        if user is None:
            user = User(email=DEMO_EMAIL, password_hash=hash_password(DEMO_PASSWORD), full_name="Demo User")
            db.add(user)
            db.commit()
            db.refresh(user)
        profile_exists = db.query(Profile).filter(Profile.user_id == user.id).one_or_none()
        if profile_exists is None:
            inp = ProfileInput(
                age=28, gender="male", height_cm=175, current_weight_kg=80, target_weight_kg=70,
                activity_level="moderate", fitness_goal="weight_loss", dietary_preference="halal_iranian",
                allergies=["peanuts"], medical_conditions=[], workout_location="home", workout_days_per_week=4,
            )
            metrics = compute_all_metrics(inp)
            db.add(Profile(user_id=user.id, onboarding_completed=True, **inp.model_dump(), **metrics.model_dump()))
            db.commit()
        today = date.today()
        for i in range(7):
            day = today - timedelta(days=6 - i)
            exists = db.query(ProgressLog).filter(
                ProgressLog.user_id == user.id, ProgressLog.logged_date == day
            ).one_or_none()
            if exists is None:
                db.add(ProgressLog(
                    user_id=user.id, logged_date=day,
                    weight_kg=round(80.5 - i * 0.35, 2), water_ml=2000 + i * 100,
                    sleep_hours=7.0 + (i % 3) * 0.5, energy_level=3 + (i % 3),
                    adherence_score=6 + (i % 4), mood=["good", "great", "neutral"][i % 3],
                ))
        db.commit()
        has_log = db.query(FoodLog).filter(FoodLog.user_id == user.id, FoodLog.logged_date == today).one_or_none()
        if has_log is None:
            db.add(FoodLog(
                user_id=user.id, logged_date=today, meal_type="lunch",
                items=[{
                    "name_en": "Joojeh Kabab", "name_fa": "جوجه‌کباب", "grams": 280,
                    "serving_label": "1 skewer with rice", "calories": 375, "protein_g": 34,
                    "carbs_g": 21, "fat_g": 15, "confidence": 0.93, "nutrition_source": "local_db",
                }],
                total_calories=375, total_protein_g=34, total_carbs_g=21, total_fat_g=15,
            ))
            db.commit()
        return user


def main() -> int:
    init_db()
    count = seed_foods()
    user = seed_demo_user()
    print(f"Seeded {count} food_items; demo user {user.email} ready.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
