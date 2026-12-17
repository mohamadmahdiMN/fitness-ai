"""Evaluate the trained recognizer on a verified-label set (PDF §3: JFB).

Usage:
    python ml/evaluate.py --model ml/models/food_model.pkl --data-root data/jfb
    python ml/evaluate.py --demo

Writes reports/eval_metrics.json with accuracy, macro precision/recall/F1 and
the confusion matrix, plus reports/eval_confusion.csv. The evaluation set must
use the same <class> folder layout and class names as training; unseen labels
are reported in `skipped_labels` instead of crashing the run.
"""
from __future__ import annotations

import argparse
import csv
import json
import pickle
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support  # noqa: E402

from datasets import list_class_images  # noqa: E402
from demo_data import generate_demo_dataset  # noqa: E402
from features import FEATURE_VERSION, extract_features  # noqa: E402

HERE = Path(__file__).resolve().parent


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--model", type=Path, default=HERE / "models" / "food_model.pkl")
    ap.add_argument("--data-root", type=Path, default=None, help="JFB root (class folders)")
    ap.add_argument("--demo", action="store_true", help="evaluate on a fresh synthetic set (seed 123)")
    ap.add_argument("--data-dir", type=Path, default=HERE / "data")
    args = ap.parse_args()

    with args.model.open("rb") as fh:
        bundle = pickle.load(fh)
    if bundle.get("feature_version") != FEATURE_VERSION:
        raise SystemExit(f"Feature mismatch: model v{bundle.get('feature_version')} != code v{FEATURE_VERSION}")
    pipeline, classes = bundle["pipeline"], list(bundle.get("classes") or [])

    root = generate_demo_dataset(args.data_dir / "demo_eval", per_class=12, seed=123) if args.demo else args.data_root
    if root is None:
        ap.error("--data-root or --demo is required")

    mapping = list_class_images(root)
    X, y_true, skipped = [], [], []
    for label, paths in mapping.items():
        if label not in classes:
            skipped.append(label)
            continue
        for path in paths:
            X.append(extract_features(path))
            y_true.append(label)
    if not X:
        raise SystemExit(f"No evaluable images under {root} for known classes {classes}")

    y_pred = pipeline.predict(np.vstack(X))
    accuracy = float(accuracy_score(y_true, y_pred))
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_true, y_pred, labels=classes, average="macro", zero_division=0
    )
    cm = confusion_matrix(y_true, y_pred, labels=classes)

    report_dir = HERE / "reports"
    report_dir.mkdir(parents=True, exist_ok=True)
    report = {
        "dataset": str(root),
        "n_images": int(len(y_true)),
        "accuracy": accuracy,
        "precision_macro": float(precision),
        "recall_macro": float(recall),
        "f1_macro": float(f1),
        "classes": classes,
        "skipped_labels": skipped,
        "confusion_matrix": cm.tolist(),
    }
    (report_dir / "eval_metrics.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    with (report_dir / "eval_confusion.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["true\\pred", *classes])
        for label, row in zip(classes, cm):
            writer.writerow([label, *row.tolist()])
    print(f"Accuracy {accuracy:.4f} | F1 macro {float(f1):.4f} | n={len(y_true)}")
    if skipped:
        print(f"Skipped labels not in model: {skipped}")
    print(f"Saved {report_dir / 'eval_metrics.json'} and eval_confusion.csv")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
