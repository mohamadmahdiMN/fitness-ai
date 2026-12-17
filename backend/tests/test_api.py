"""API contract tests. Expected nutrition values are computed by hand from the
Mifflin-St Jeor formulas in src/lib/nutrition/calculator.ts."""

PROFILE = {
    "age": 30,
    "gender": "male",
    "height_cm": 180,
    "current_weight_kg": 80,
    "target_weight_kg": 72,
    "activity_level": "moderate",
    "fitness_goal": "weight_loss",
    "dietary_preference": "standard",
    "allergies": [],
    "medical_conditions": [],
    "workout_location": "gym",
    "workout_days_per_week": 4,
}


def test_health(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"
    assert "usda_configured" in body and "food_model_loaded" in body


def test_protected_endpoints_require_token(client):
    assert client.post("/api/v1/nutrition/calculate", json=PROFILE).status_code == 401
    assert client.get("/api/v1/profiles/me").status_code == 401


def test_calculate_matches_ts_formulas(client, auth_headers):
    res = client.post("/api/v1/nutrition/calculate", json=PROFILE, headers=auth_headers)
    assert res.status_code == 200, res.text
    m = res.json()
    assert m["bmi"] == 24.7
    assert m["bmr"] == 1780
    assert m["tdee"] == 2759
    assert m["target_calories"] == 2259
    assert m["target_protein_g"] == 128
    assert m["target_fat_g"] == 70
    total = m["target_protein_g"] * 4 + m["target_carbs_g"] * 4 + m["target_fat_g"] * 9
    assert abs(total - m["target_calories"]) <= 4
    assert m["target_water_ml"] == 2950


def test_calculate_rejects_invalid_profile(client, auth_headers):
    bad = {**PROFILE, "age": 3}
    assert client.post("/api/v1/nutrition/calculate", json=bad, headers=auth_headers).status_code == 422


def test_usda_search_without_key_returns_503(client, auth_headers):
    res = client.get("/api/v1/foods/usda/search?q=rice", headers=auth_headers)
    assert res.status_code in (503, 200)  # 200 only if a key happens to be configured


def test_vision_quality_and_recognize(client, auth_headers, sample_image_bytes):
    res = client.post("/api/v1/vision/quality", files={"file": ("meal.png", sample_image_bytes, "image/png")}, headers=auth_headers)
    assert res.status_code == 200, res.text
    meta = res.json()
    assert meta["width"] == 96 and meta["quality_score"] >= 5
    assert meta["tips_en"] and meta["tips_fa"]

    res = client.post("/api/v1/vision/recognize", files={"file": ("meal.png", sample_image_bytes, "image/png")}, headers=auth_headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["label"] and 0.0 <= body["confidence"] <= 1.0
    assert body["source"] in ("trained_model", "heuristic_fallback")


def test_coach_websocket_streams_tokens(client, auth_headers):
    token = auth_headers["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect(f"/api/v1/coach/ws?token={token}") as ws:
        ws.send_json({
            "messages": [{"role": "user", "content": "How much protein should I eat for dinner?"}],
            "context": {"name": "Test", "language": "en", "remaining_calories": 800,
                        "today_calories": 1200, "goal_label": "weight loss"},
        })
        text = ""
        while True:
            msg = ws.receive_json()
            if msg["type"] == "done":
                break
            assert msg["type"] == "token"
            text += msg["content"]
    assert "800" in text and "protein" in text.lower()
