"""Feature extraction for the food recognizer.

FEATURE_VERSION 1 — must stay byte-identical to backend/app/cv.py:extract_features
so a model trained here can be served by the FastAPI backend. 152-d vector:
RGB histograms (3x16) + HSV histograms (16+8+8) + 8x8 grayscale + colour
moments (6) + gradient stats (2). OpenCV is used when available for resize;
Pillow is the portable fallback.
"""
from __future__ import annotations

import io
from pathlib import Path

import numpy as np
from PIL import Image

FEATURE_VERSION = 1


def extract_features_from_image(img: Image.Image) -> np.ndarray:
    img = img.convert("RGB").resize((64, 64))
    rgb = np.asarray(img).astype(np.float32) / 255.0
    hsv = np.asarray(img.convert("HSV")).astype(np.float32) / 255.0

    feats: list[float] = []
    for c in range(3):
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

    for c in range(3):
        feats.append(float(rgb[:, :, c].mean()))
        feats.append(float(rgb[:, :, c].std()))
    gray = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]) * 255.0
    grad_x = np.abs(np.diff(gray, axis=1))
    feats.append(float(grad_x.mean() / 255.0) if grad_x.size else 0.0)
    feats.append(float(grad_x.std() / 255.0) if grad_x.size else 0.0)
    return np.asarray(feats, dtype=np.float32)


def extract_features(image_path: str | Path) -> np.ndarray:
    with Image.open(image_path) as img:
        return extract_features_from_image(img.copy())


def extract_features_from_bytes(data: bytes) -> np.ndarray:
    with Image.open(io.BytesIO(data)) as img:
        return extract_features_from_image(img.copy())
