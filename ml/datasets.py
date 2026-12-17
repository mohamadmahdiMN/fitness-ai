"""Dataset ingestion for the food-recognition model (PDF §3).

Layouts accepted (class-folder-per-label, the Food-101 convention):
    <root>/<class_name>/*.jpg|png|webp

* Food-101 — 101 international classes. Download helper below points at the
  official ETH Zurich archive; run once, then point --data-root at the
  extracted `food-101/images` folder.
* CAFSD — Iranian/Central-Asian dishes (the project's competitive advantage:
  classes such as ghormeh_sabzi, joojeh_kabab, fesenjan). CAFSD is distributed
  through research channels rather than a single public URL, so the trainer
  accepts any local folder in the same class-per-folder layout (e.g. an
  extracted CAFSD export or images collected with ml/scrape_images.py).
* JFB — held-out evaluation set with verified labels, same layout; consumed
  by ml/evaluate.py, never trained on.
"""
from __future__ import annotations

import hashlib
import tarfile
import urllib.request
from pathlib import Path

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
FOOD101_URL = "http://data.vision.ee.ethz.ch/cv/datasets/food-101/food-101.tar.gz"


def download_food101(dest_dir: str | Path, url: str = FOOD101_URL) -> Path:
    """Download + extract Food-101 (~5 GB) into dest_dir. Returns the images root."""
    dest = Path(dest_dir)
    dest.mkdir(parents=True, exist_ok=True)
    archive = dest / "food-101.tar.gz"
    if not archive.exists():
        print(f"Downloading Food-101 from {url} ...")
        urllib.request.urlretrieve(url, archive)
    print("Extracting Food-101 ...")
    with tarfile.open(archive) as tar:
        tar.extractall(dest)  # trusted official archive; local research use only
    images = dest / "food-101" / "images"
    if not images.exists():
        raise FileNotFoundError(f"Expected Food-101 images at {images}")
    return images


def list_class_images(root: str | Path) -> dict[str, list[Path]]:
    """{class_name: [image paths]} for every class folder under root."""
    root = Path(root)
    if not root.is_dir():
        raise FileNotFoundError(f"Dataset root not found: {root}")
    classes: dict[str, list[Path]] = {}
    for class_dir in sorted(p for p in root.iterdir() if p.is_dir()):
        images = sorted(p for p in class_dir.rglob("*") if p.suffix.lower() in IMAGE_EXTENSIONS)
        if images:
            classes[class_dir.name] = images
    if not classes:
        raise FileNotFoundError(
            f"No class folders with images under {root}. "
            "Expected <root>/<class_name>/*.jpg layout (Food-101 / CAFSD / JFB)."
        )
    return classes


def perceptual_fingerprint(path: str | Path) -> str:
    """Small-file dedup key: sha256 of the first 64 KB (exact-duplicate guard for scraped data)."""
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read(65536)).hexdigest()


# Bilingual labels for the classes the demo/trainer knows about.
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
