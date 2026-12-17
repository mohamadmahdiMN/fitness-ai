"""OpenCV-style image quality pipeline + fixed-length feature extractor.

Mirrors src/lib/cv/imageProcessor.ts (Laplacian-variance sharpness, brightness
lighting classes, color richness, quality score 5-100, CLAHE enhancement when
OpenCV is available, graceful Pillow gain-stretch fallback).

FEATURE_VERSION 1 is shared with ml/features.py — the trained model and this
serving code MUST extract identical vectors. Keep the two in sync.
"""
from __future__ import annotations

import io

import numpy as np
from PIL import Image

FEATURE_VERSION = 1
MAX_EDGE = 1024


def load_rgb(image_bytes: bytes, max_edge: int = MAX_EDGE) -> Image.Image:
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    if max(img.size) > max_edge:
        img.thumbnail((max_edge, max_edge))
    return img


def _grayscale(rgb: np.ndarray) -> np.ndarray:
    return (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]).astype(np.float32)


def _tips(is_blurry: bool, lighting: str, lang: str) -> list[str]:
    tips: list[str] = []
    if is_blurry:
        tips.append("تصویر کمی تار است؛ دوربین را ثابت نگه دارید." if lang == "fa"
                    else "Photo is slightly blurry; hold the camera steady.")
    if lighting == "too_dark":
        tips.append("نور کم بود؛ به‌طور خودکار بهبود پیدا کرد." if lang == "fa"
                    else "Low light detected; auto-enhanced.")
    elif lighting == "overexposed":
        tips.append("نور بیش از حد بود؛ به‌طور خودکار اصلاح شد." if lang == "fa"
                    else "Overexposed; auto-corrected.")
    else:
        tips.append("کیفیت نور عالی است." if lang == "fa" else "Lighting is great.")
    return tips


def analyze_quality(image_bytes: bytes) -> dict:
    """Compute the same ImageQualityMeta shape the frontend stores in food_logs."""
    img = load_rgb(image_bytes)
    width, height = img.size
    rgb = np.asarray(img).astype(np.float32)
    gray = _grayscale(rgb)

    # Laplacian variance = sharpness (same kernel as the browser pipeline)
    if gray.shape[0] > 2 and gray.shape[1] > 2:
        lap = (4 * gray[1:-1, 1:-1] - gray[:-2, 1:-1] - gray[2:, 1:-1]
               - gray[1:-1, :-2] - gray[1:-1, 2:])
        sharpness = float(np.var(lap))
    else:
        sharpness = 0.0
    is_blurry = sharpness < 100

    brightness = float(np.mean(gray)) if gray.size else 0.0
    lighting = "too_dark" if brightness < 70 else "overexposed" if brightness > 200 else "optimal"

    # color richness: distinct (saturation-span, value) buckets over sampled pixels
    sample = rgb[::4, ::4].reshape(-1, 3)
    mx = sample.max(axis=1)
    mn = sample.min(axis=1)
    buckets = set(zip(np.round((mx - mn) / 16) * 16, np.round(mx / 32)))
    color_richness = int(min(100, round((len(buckets) / max(1, len(sample))) * 800)))

    quality_score = 100
    if is_blurry:
        quality_score -= 40
    if lighting != "optimal":
        quality_score -= 25
    quality_score -= max(0, 30 - color_richness)
    quality_score = max(5, min(100, quality_score))

    enhanced = lighting != "optimal"
    return {
        "width": width,
        "height": height,
        "aspect_ratio": round(width / height, 2) if height else 0,
        "sharpness": round(sharpness),
        "is_blurry": bool(is_blurry),
        "brightness": round(brightness),
        "lighting_status": lighting,
        "color_richness": color_richness,
        "quality_score": quality_score,
        "enhanced": enhanced,
        "tips_en": _tips(is_blurry, lighting, "en"),
        "tips_fa": _tips(is_blurry, lighting, "fa"),
    }


def enhance(image_bytes: bytes) -> bytes:
    """CLAHE via OpenCV when available; otherwise a mean-target gain stretch."""
    meta = analyze_quality(image_bytes)
    img = load_rgb(image_bytes)
    if not meta["enhanced"]:
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=82)
        return out.getvalue()
    try:
        import cv2  # optional acceleration; Pillow path below is the fallback

        arr = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2LAB)
        lab_l, lab_a, lab_b = cv2.split(arr)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        lab_l = clahe.apply(lab_l)
        out_arr = cv2.cvtColor(cv2.merge((lab_l, lab_a, lab_b)), cv2.COLOR_LAB2RGB)
        ok, buf = cv2.imencode(".jpg", cv2.cvtColor(out_arr, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 82])
        if ok:
            return buf.tobytes()
    except Exception:
        pass
    arr = np.asarray(img).astype(np.float32)
    gain = min(1.6, 128 / max(1.0, meta["brightness"]))
    arr = np.clip((arr - 128) * gain + 128, 0, 255).astype(np.uint8)
    out = io.BytesIO()
    Image.fromarray(arr).save(out, format="JPEG", quality=82)
    return out.getvalue()


def extract_features(image_bytes: bytes) -> np.ndarray:
    """Fixed-length (152-d) descriptor shared with ml/features.py (FEATURE_VERSION 1)."""
    img = load_rgb(image_bytes, max_edge=10**9).resize((64, 64))
    rgb = np.asarray(img).astype(np.float32) / 255.0
    hsv = np.asarray(img.convert("HSV")).astype(np.float32) / 255.0

    feats: list[float] = []
    for c in range(3):  # RGB histograms, 16 bins each
        hist, _ = np.histogram(rgb[:, :, c], bins=16, range=(0, 1))
        feats.extend((hist / hist.sum()).tolist())
    hist_h, _ = np.histogram(hsv[:, :, 0], bins=16, range=(0, 1))
    feats.extend((hist_h / hist_h.sum()).tolist())
    hist_s, _ = np.histogram(hsv[:, :, 1], bins=8, range=(0, 1))
    feats.extend((hist_s / hist_s.sum()).tolist())
    hist_v, _ = np.histogram(hsv[:, :, 2], bins=8, range=(0, 1))
    feats.extend((hist_v / hist_v.sum()).tolist())

    gray_small = np.asarray(img.convert("L").resize((8, 8))).astype(np.float32) / 255.0
    feats.extend(gray_small.flatten().tolist())

    for c in range(3):  # color moments
        feats.append(float(rgb[:, :, c].mean()))
        feats.append(float(rgb[:, :, c].std()))
    grad_x = np.abs(np.diff(_grayscale(np.asarray(img.resize((64, 64))).astype(np.float32)), axis=1))
    feats.append(float(grad_x.mean() / 255.0) if grad_x.size else 0.0)
    feats.append(float(grad_x.std() / 255.0) if grad_x.size else 0.0)
    return np.asarray(feats, dtype=np.float32)
