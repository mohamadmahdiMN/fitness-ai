"""Train the food-recognition model (PDF §3: Food-101 + CAFSD).

Usage:
    python ml/train.py --demo                       # synthetic data, seconds
    python ml/train.py --food101-root data/food-101/images --cafsd-root data/cafsd
    python ml/train.py --download-food101 --out-dir data

Output: models/food_model.pkl  {pipeline, classes, feature_version, label_fa}
        reports/train_metrics.json (held-out accuracy, per-class counts)

The sklearn pipeline (scaler + logistic regression) consumes the exact
152-d OpenCV-style descriptor in ml/features.py that the FastAPI backend
recomputes at serving time (backend/app/cv.py, FEATURE_VERSION 1).
"""
from __future__ import annotations

import argparse
import json
import pickle
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402
from sklearn.metrics import accuracy_score  # noqa: E402
from sklearn.model_selection import train_test_split  # noqa: E402
from sklearn.pipeline import Pipeline  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402

from datasets import LABEL_FA, download_food101, list_class_images, perceptual_fingerprint  # noqa: E402
from demo_data import generate_demo_dataset  # noqa: E402
from features import FEATURE_VERSION, extract_features  # noqa: E402

HERE = Path(__file__).resolve().parent
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def collect(roots: dict[str, Path]) -> tuple[np.ndarray, np.ndarray, dict[str, int]]:
    """Merge dataset roots (Food-101 + CAFSD), deduplicating exact files."""
    X, y, seen, counts = [], [], set(), {}
    for source, root in roots.items():
        mapping = list_class_images(root)
        for label, paths in mapping.items():
            for path in paths:
                fp = perceptual_fingerprint(path)
                if fp in seen:
                    continue
                seen.add(fp)
                X.append(extract_features(path))
                y.append(label)
                counts[label] = counts.get(label, 0) + 1
        print(f"[{source}] {root}: {sum(counts.values())} usable images so far")
    return np.vstack(X), np.asarray(y), counts


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--demo", action="store_true", help="train on the synthetic demo dataset")
    ap.add_argument("--download-food101", action="store_true", help="download official Food-101 first")
    ap.add_argument("--food101-root", type=Path, default=None, help="Food-101 images root (class folders)")
    ap.add_argument("--cafsd-root", type=Path, default=None, help="CAFSD root (class folders, Iranian dishes)")
    ap.add_argument("--data-dir", type=Path, default=HERE / "data", help="where --download-food101/--demo put data")
    ap.add_argument("--max-per-class", type=int, default=0, help="cap images/class (0 = all)")
    ap.add_argument("--test-size", type=float, default=0.2)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    roots: dict[str, Path] = {}
    if args.download_food101:
        roots["food101"] = download_food101(args.data_dir)
    if args.food101_root:
        roots["food101"] = args.food101_root
    if args.cafsd_root:
        roots["cafsd"] = args.cafsd_root
    if args.demo:
        roots["demo"] = generate_demo_dataset(args.data_dir / "demo", per_class=40, seed=args.seed)
    if not roots:
        ap.error("Give --demo, --download-food101, --food101-root and/or --cafsd-root")

    X, y, counts = collect(roots)
    if args.max_per_class:
        keep = []
        per: dict[str, int] = {}
        for idx, label in enumerate(y):
            if per.get(label, 0) < args.max_per_class:
                keep.append(idx)
                per[label] = per.get(label, 0) + 1
        X, y = X[keep], y[keep]

    classes = sorted(set(y.tolist()))
    if len(classes) < 2:
        raise SystemExit("Need at least 2 classes to train")
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=args.test_size, random_state=args.seed, stratify=y
    )
    pipeline = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(max_iter=1000, C=4.0)),
    ])
    print(f"Training on {len(y_train)} images, {len(classes)} classes ...")
    pipeline.fit(X_train, y_train)
    accuracy = float(accuracy_score(y_test, pipeline.predict(X_test)))
    print(f"Held-out accuracy: {accuracy:.4f}")

    model_path = HERE / "models" / "food_model.pkl"
    model_path.parent.mkdir(parents=True, exist_ok=True)
    with model_path.open("wb") as fh:
        pickle.dump({
            "pipeline": pipeline,
            "classes": classes,
            "feature_version": FEATURE_VERSION,
            "label_fa": LABEL_FA,
            "trained_on": {label: int(counts.get(label, 0)) for label in classes},
            "sources": list(roots.keys()),
        }, fh)

    report = {
        "accuracy": accuracy,
        "n_train": int(len(y_train)),
        "n_test": int(len(y_test)),
        "classes": classes,
        "per_class_images": {label: int(counts.get(label, 0)) for label in classes},
        "sources": list(roots.keys()),
        "feature_version": FEATURE_VERSION,
        "model_path": str(model_path),
    }
    report_path = HERE / "reports" / "train_metrics.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved {model_path}\nSaved {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
