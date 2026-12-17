"""Food recognition: trained Food-101+CAFSD model when present, heuristic fallback otherwise.

The trained artifact (ml/models/food_model.pkl) is a dict:
    {"pipeline": sklearn estimator, "classes": [...], "feature_version": 1}
trained by ml/train.py. When no artifact exists the endpoint still answers —
using a dominant-colour heuristic labelled source="heuristic_fallback" with low
confidence — so the system degrades honestly instead of pretending to know.
"""
from __future__ import annotations

import io
import pickle
from pathlib import Path

import numpy as np
from PIL import Image

from .config import get_settings
from .cv import FEATURE_VERSION, analyze_quality, extract_features

LABEL_FA: dict[str, str] = {
    "ghormeh_sabzi": "قرمه سبزی",
    "joojeh_kabab": "جوجه‌کباب",
    "chelo_kebab_koobideh": "چلوکباب کوبیده",
    "zereshk_polo_morgh": "زرشک‌پلو با مرغ",
    "fesenjan": "فسنجان",
    "gheimeh": "قیمه",
    "ash_reshteh": "آش رشته",
    "kuku_sabzi": "کوکو سبزی",
    "mirza_ghasemi": "میرزا قاسمی",
    "adasi": "عدسی",
    "pizza": "پیتزا",
    "burger": "همبرگر",
    "pasta": "پاستا",
    "sushi": "سوشی",
    "salad": "سالاد",
    "steak": "استیک",
    "fried_rice": "برنج سرخ‌شده",
    "tacos": "تاکو",
    "pancakes": "پنکیک",
    "ice_cream": "بستنی",
}

_model: dict | None = None
_model_loaded = False


def load_model() -> dict | None:
    global _model, _model_loaded
    if _model_loaded:
        return _model
    _model_loaded = True
    path = Path(get_settings().ml_model_path)
    if not path.exists():
        return None
    try:
        with path.open("rb") as fh:
            bundle = pickle.load(fh)
        if isinstance(bundle, dict) and bundle.get("feature_version") == FEATURE_VERSION:
            _model = bundle
    except Exception:
        _model = None
    return _model


def model_loaded() -> bool:
    return load_model() is not None


def _heuristic_label(image_bytes: bytes) -> tuple[str, float]:
    """Dominant-hue guess used only before ml/train.py has produced a model."""
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB").resize((32, 32))
    arr = np.asarray(img).astype(np.float32)
    mean = arr.reshape(-1, 3).mean(axis=0)
    r, g, b = (mean / 255.0).tolist()
    mx, mn = max(r, g, b), min(r, g, b)
    if mx - mn < 0.12:  # near-gray: rice-like plate
        return ("chelo_kebab_koobideh", 0.30) if mx > 0.6 else ("steak", 0.25)
    if g == mx and g > r and g > b:
        return ("ghormeh_sabzi", 0.32) if r < 0.45 else ("salad", 0.30)
    if r == mx and r > g + 0.08:
        return ("pizza", 0.30) if b < 0.35 else ("salad", 0.28)
    if r == mx and g > b:
        return ("joojeh_kabab", 0.30)
    return ("burger", 0.25)


def recognize(image_bytes: bytes) -> dict:
    quality = analyze_quality(image_bytes)
    bundle = load_model()
    if bundle is not None:
        features = extract_features(image_bytes).reshape(1, -1)
        pipeline = bundle["pipeline"]
        classes = list(bundle.get("classes") or getattr(pipeline, "classes_", []))
        label = str(pipeline.predict(features)[0])
        confidence = 0.5
        if hasattr(pipeline, "predict_proba"):
            proba = pipeline.predict_proba(features)[0]
            confidence = float(proba.max())
            label = str(classes[int(proba.argmax())]) if classes else label
        source = "trained_model"
    else:
        label, confidence = _heuristic_label(image_bytes)
        source = "heuristic_fallback"
    return {
        "label": label,
        "label_fa": LABEL_FA.get(label, label.replace("_", " ")),
        "confidence": round(max(0.0, min(1.0, confidence)), 3),
        "source": source,
        "feature_version": FEATURE_VERSION,
        "quality": quality,
    }
