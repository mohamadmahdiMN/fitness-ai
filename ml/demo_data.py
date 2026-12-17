"""Synthetic demo dataset generator.

Used by `train.py --demo` / `evaluate.py --demo` so the full pipeline runs
end-to-end in seconds, without downloading gigabytes of Food-101/CAFSD.
Each class gets a distinct colour/texture signature (plates of green stew,
orange kebab, white rice, red pizza, ...). This proves the plumbing and the
serving contract; production accuracy comes from training on real data.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

# class -> (base RGB, accent RGB, pattern)
DEMO_CLASSES: dict[str, tuple[tuple[int, int, int], tuple[int, int, int], str]] = {
    "ghormeh_sabzi": ((62, 92, 48), (38, 60, 30), "blobs"),
    "joojeh_kabab": ((198, 118, 52), (150, 78, 30), "stripes"),
    "chelo_kebab_koobideh": ((214, 196, 160), (240, 236, 220), "grains"),
    "fesenjan": ((92, 58, 40), (120, 76, 44), "blobs"),
    "ash_reshteh": ((176, 152, 96), (96, 118, 74), "speckle"),
    "pizza": ((206, 148, 66), (168, 52, 44), "speckle"),
    "burger": ((186, 130, 72), (96, 58, 38), "stripes"),
    "salad": ((104, 172, 78), (204, 88, 84), "blobs"),
    "sushi": ((238, 238, 232), (52, 58, 64), "stripes"),
    "pancakes": ((216, 176, 116), (160, 116, 64), "rings"),
}


def _render(rng: np.random.Generator, base, accent, pattern: str) -> Image.Image:
    size = 128
    arr = np.tile(np.asarray(base, dtype=np.float32), (size, size, 1))
    arr += rng.normal(0, 10, arr.shape).astype(np.float32)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)
    for _ in range(int(rng.integers(10, 26))):
        x, y = int(rng.integers(0, size)), int(rng.integers(0, size))
        r = int(rng.integers(4, 18))
        jitter = tuple(int(np.clip(c + rng.integers(-24, 24), 0, 255)) for c in accent)
        if pattern in ("blobs", "speckle"):
            draw.ellipse([x - r, y - r, x + r, y + r], fill=jitter)
        elif pattern == "stripes":
            draw.rectangle([x, y, x + r * 3, y + max(3, r // 3)], fill=jitter)
        elif pattern == "grains":
            draw.ellipse([x - r // 2, y - 2, x + r // 2, y + 2], fill=jitter)
        else:  # rings
            draw.ellipse([x - r, y - r, x + r, y + r], outline=jitter, width=3)
    return img


def generate_demo_dataset(root: str | Path, per_class: int = 40, seed: int = 42) -> Path:
    root = Path(root)
    rng = np.random.default_rng(seed)
    for label, (base, accent, pattern) in DEMO_CLASSES.items():
        class_dir = root / label
        class_dir.mkdir(parents=True, exist_ok=True)
        for i in range(per_class):
            img = _render(rng, base, accent, pattern)
            img.save(class_dir / f"{label}_{i:03d}.jpg", quality=88)
    return root
