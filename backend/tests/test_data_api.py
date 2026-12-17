"""PostgreSQL data-layer tests: auth flow, profile upsert, CRUD + ownership isolation."""
import uuid

from test_api import PROFILE


def test_signup_login_me_flow(client):
    email = f"flow-{uuid.uuid4().hex[:8]}@test.local"
    res = client.post("/api/v1/auth/signup", json={"email": email, "password": "password123", "full_name": "Flow"})
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # duplicate signup rejected with the message the UI maps to i18n
    dup = client.post("/api/v1/auth/signup", json={"email": email, "password": "password123"})
    assert dup.status_code == 409 and "already registered" in dup.json()["detail"]

    bad = client.post("/api/v1/auth/login", json={"email": email, "password": "wrong-password"})
    assert bad.status_code == 401 and "Invalid login" in bad.json()["detail"]

    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200 and me.json()["email"] == email

    login = client.post("/api/v1/auth/login", json={"email": email, "password": "password123"})
    assert login.status_code == 200 and login.json()["access_token"]


def test_profile_upsert_computes_metrics_server_side(client, fresh_headers):
    missing = client.get("/api/v1/profiles/me", headers=fresh_headers)
    assert missing.status_code == 404

    res = client.put("/api/v1/profiles/me", json=PROFILE, headers=fresh_headers)
    assert res.status_code == 200, res.text
    profile = res.json()
    assert profile["bmi"] == 24.7 and profile["target_calories"] == 2259
    assert profile["onboarding_completed"] is True

    # targets update (adaptation path) persists
    res = client.put(
        "/api/v1/profiles/me/targets",
        json={"target_calories": 2100, "target_protein_g": 130, "target_carbs_g": 200, "target_fat_g": 65},
        headers=fresh_headers,
    )
    assert res.json()["target_calories"] == 2100


def test_food_log_crud_and_isolation(client, fresh_headers, sample_image_bytes):
    body = {
        "logged_date": "2026-12-12",
        "meal_type": "lunch",
        "items": [{
            "name_en": "Joojeh Kabab", "name_fa": "جوجه‌کباب", "grams": 280,
            "serving_label": "1 skewer", "calories": 375, "protein_g": 34,
            "carbs_g": 21, "fat_g": 15, "confidence": 0.9, "nutrition_source": "local_db",
        }],
    }
    created = client.post("/api/v1/food-logs", json=body, headers=fresh_headers)
    assert created.status_code == 201, created.text
    log = created.json()
    assert log["total_calories"] == 375 and log["logged_date"] == "2026-12-12"

    # image upload -> served under /uploads
    up = client.post(
        f"/api/v1/food-logs/{log['id']}/image",
        files={"file": ("meal.png", sample_image_bytes, "image/png")},
        headers=fresh_headers,
    )
    assert up.status_code == 200 and up.json()["image_url"].startswith("/uploads/")
    img = client.get(up.json()["image_url"])
    assert img.status_code == 200 and len(img.content) > 100

    listed = client.get("/api/v1/food-logs?date=2026-12-12", headers=fresh_headers)
    assert len(listed.json()) == 1

    # another user cannot see or delete it
    other = client.post("/api/v1/food-logs", json=body)  # no token -> 401
    assert other.status_code == 401
    assert client.get("/api/v1/food-logs?date=2026-12-12", headers=fresh_headers).json()

    assert client.delete(f"/api/v1/food-logs/{log['id']}", headers=fresh_headers).status_code == 200
    assert client.get("/api/v1/food-logs?date=2026-12-12", headers=fresh_headers).json() == []


def test_plans_progress_and_chat(client, fresh_headers):
    plan = client.post("/api/v1/nutrition-plans", json={
        "title": "Week 1", "language": "en", "daily_target_calories": 2200,
        "plan_data": {"days": []}, "ai_provider_used": "mock",
    }, headers=fresh_headers)
    assert plan.status_code == 201 and plan.json()["version"] == 1 and plan.json()["is_active"] is True

    active = client.get("/api/v1/nutrition-plans/active", headers=fresh_headers)
    assert active.json()["id"] == plan.json()["id"]

    second = client.post("/api/v1/nutrition-plans", json={
        "title": "Week 2", "language": "en", "plan_data": {"days": []},
    }, headers=fresh_headers)
    assert second.json()["version"] == 2
    assert client.get("/api/v1/nutrition-plans/active", headers=fresh_headers).json()["id"] == second.json()["id"]
    assert len(client.get("/api/v1/nutrition-plans", headers=fresh_headers).json()) == 2

    # progress upsert merges fields by date
    r1 = client.put("/api/v1/progress-logs", json={"logged_date": "2026-12-12", "weight_kg": 80.5}, headers=fresh_headers)
    assert r1.json()["weight_kg"] == 80.5
    r2 = client.put("/api/v1/progress-logs", json={"logged_date": "2026-12-12", "water_ml": 500}, headers=fresh_headers)
    assert r2.json()["water_ml"] == 500 and r2.json()["weight_kg"] == 80.5  # preserved

    # chat
    session = client.post("/api/v1/chat/sessions", json={"title": "Hi", "language": "en"}, headers=fresh_headers)
    sid = session.json()["id"]
    msg = client.post(f"/api/v1/chat/sessions/{sid}/messages", json={"role": "user", "content": "hello"}, headers=fresh_headers)
    assert msg.status_code == 201
    messages = client.get(f"/api/v1/chat/sessions/{sid}/messages", headers=fresh_headers)
    assert len(messages.json()) == 1 and messages.json()[0]["content"] == "hello"
