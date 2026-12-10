"""Evaluate + calibrate the existing binary ONNX freshness model.

This script is intentionally runnable without PyTorch. It is useful right now
because the repository contains `stage2_freshness.onnx` but not the source
datasets used to create it.

It reports honest metrics on whatever labelled folder you give it (by default
the existing val crops) and fits a single temperature by minimising NLL.

Outputs:
    models/reports/stage2_binary_eval.json
    models/reports/stage2_binary_eval.md
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

BASE = Path(__file__).resolve().parent.parent
DEFAULT_MODEL = BASE / "models" / "weights" / "stage2_freshness.onnx"
DEFAULT_DATA = BASE / "datasets" / "processed" / "stage2_crops" / "val"
REPORTS = BASE / "models" / "reports"
MEAN = np.asarray([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.asarray([0.229, 0.224, 0.225], dtype=np.float32)


def preprocess(path: Path, flip: bool = False) -> np.ndarray:
    image = Image.open(path).convert("RGB").resize((224, 224), Image.Resampling.BILINEAR)
    if flip:
        image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    array = np.asarray(image, dtype=np.float32) / 255.0
    array = (array - MEAN) / STD
    return array.transpose(2, 0, 1)


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits / max(temperature, 1e-3)
    scaled = scaled - scaled.max(axis=1, keepdims=True)
    exp = np.exp(scaled)
    return exp / exp.sum(axis=1, keepdims=True)


def nll(probs: np.ndarray, targets: np.ndarray) -> float:
    clipped = np.clip(probs[np.arange(len(targets)), targets], 1e-12, 1.0)
    return float(-np.log(clipped).mean())


def ece(probs: np.ndarray, targets: np.ndarray, bins: int = 10) -> float:
    confidence = probs.max(axis=1)
    predictions = probs.argmax(axis=1)
    correct = (predictions == targets).astype(np.float32)
    total = len(targets)
    value = 0.0
    edges = np.linspace(0.0, 1.0, bins + 1)
    for low, high in zip(edges[:-1], edges[1:]):
        mask = (confidence > low) & (confidence <= high)
        if not np.any(mask):
            continue
        value += (
            abs(correct[mask].mean() - confidence[mask].mean())
            * mask.sum()
            / total
        )
    return float(value)


def fit_temperature(logits: np.ndarray, targets: np.ndarray) -> float:
    candidates = np.linspace(0.35, 6.0, 1131)
    best_t, best_nll = 1.0, float("inf")
    for temperature in candidates:
        value = nll(softmax(logits, float(temperature)), targets)
        if value < best_nll:
            best_t, best_nll = float(temperature), value
    return best_t


def metrics(probs: np.ndarray, targets: np.ndarray, classes: list[str]) -> dict:
    predictions = probs.argmax(axis=1)
    accuracy = float((predictions == targets).mean())
    confusion = np.zeros((len(classes), len(classes)), dtype=int)
    for target, prediction in zip(targets, predictions):
        confusion[int(target), int(prediction)] += 1

    per_class = []
    for index, name in enumerate(classes):
        tp = int(confusion[index, index])
        fp = int(confusion[:, index].sum() - tp)
        fn = int(confusion[index, :].sum() - tp)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        per_class.append(
            {
                "class": name,
                "support": int(confusion[index, :].sum()),
                "precision": round(precision, 4),
                "recall": round(recall, 4),
                "f1": round(f1, 4),
            }
        )
    macro_f1 = float(np.mean([entry["f1"] for entry in per_class]))
    return {
        "accuracy": round(accuracy, 4),
        "macro_f1": round(macro_f1, 4),
        "per_class": per_class,
        "confusion_matrix": confusion.tolist(),
        "nll": round(nll(probs, targets), 4),
        "ece_10bin": round(ece(probs, targets), 4),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--tta", action="store_true")
    parser.add_argument("--report-dir", type=Path, default=REPORTS)
    args = parser.parse_args()

    if not args.model.exists():
        raise SystemExit(f"Model not found: {args.model}")
    if not args.data.exists():
        raise SystemExit(f"Validation folder not found: {args.data}")

    classes = sorted([folder.name for folder in args.data.iterdir() if folder.is_dir()])
    paths: list[Path] = []
    targets: list[int] = []
    for index, name in enumerate(classes):
        for image_path in sorted((args.data / name).glob("*")):
            if image_path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
                paths.append(image_path)
                targets.append(index)
    if not paths:
        raise SystemExit("No images found.")

    session = ort.InferenceSession(
        str(args.model), providers=["CPUExecutionProvider"]
    )
    input_name = session.get_inputs()[0].name
    logits_parts: list[np.ndarray] = []
    batch_size = 16
    for start in range(0, len(paths), batch_size):
        batch = np.stack(
            [preprocess(path) for path in paths[start : start + batch_size]]
        ).astype(np.float32)
        logits = session.run(None, {input_name: batch})[0]
        if args.tta:
            flipped = np.stack(
                [
                    preprocess(path, flip=True)
                    for path in paths[start : start + batch_size]
                ]
            ).astype(np.float32)
            flipped_logits = session.run(None, {input_name: flipped})[0]
            prob_a = softmax(logits)
            prob_b = softmax(flipped_logits)
            # Average probabilities, convert back to a single logit vector for
            # the temperature fit (log of the averaged probability).
            logits = np.log(np.clip((prob_a + prob_b) / 2.0, 1e-12, 1.0))
        logits_parts.append(logits)
        print(f"  scored {min(start + batch_size, len(paths))}/{len(paths)}", end="\r")
    print()

    logits = np.concatenate(logits_parts, axis=0)
    target_array = np.asarray(targets, dtype=np.int64)
    temperature = fit_temperature(logits, target_array)
    calibrated = softmax(logits, temperature)
    uncalibrated = softmax(logits, 1.0)

    result = {
        "model": str(args.model.resolve().relative_to(BASE)),
        "data": str(args.data.resolve().relative_to(BASE)),
        "classes": classes,
        "num_images": len(paths),
        "tta": bool(args.tta),
        "temperature": round(temperature, 4),
        "before_calibration": metrics(uncalibrated, target_array, classes),
        "after_calibration": metrics(calibrated, target_array, classes),
        "note": (
            "Metrics are computed on the supplied folder. If this is the same "
            "validation split used for early stopping, treat it as validation "
            "performance, not an untouched test result."
        ),
    }

    args.report_dir.mkdir(parents=True, exist_ok=True)
    json_path = args.report_dir / "stage2_binary_eval.json"
    json_path.write_text(json.dumps(result, indent=2), encoding="utf-8")

    before = result["before_calibration"]
    after = result["after_calibration"]
    md = f"""# Binary Stage 2 ONNX — calibration and evaluation

- Model: `{result['model']}`
- Data: `{result['data']}`
- Images: **{result['num_images']}**
- TTA: **{result['tta']}**
- Fitted temperature: **{temperature:.4f}**

| Metric | Uncalibrated (T=1) | Calibrated |
| :--- | :---: | :---: |
| Accuracy | {before['accuracy']:.4f} | {after['accuracy']:.4f} |
| Macro F1 | {before['macro_f1']:.4f} | {after['macro_f1']:.4f} |
| NLL | {before['nll']:.4f} | {after['nll']:.4f} |
| ECE (10 bins) | {before['ece_10bin']:.4f} | {after['ece_10bin']:.4f} |

## Per class

| Class | Support | Precision | Recall | F1 |
| :--- | :---: | :---: | :---: | :---: |
"""
    for entry in after["per_class"]:
        md += (
            f"| {entry['class']} | {entry['support']} | {entry['precision']:.4f} "
            f"| {entry['recall']:.4f} | {entry['f1']:.4f} |\n"
        )
    md += (
        "\n## Honest note\n\n"
        "The model was trained on isolated produce crops. This score does **not** "
        "prove performance on real phone photos of Indian thalis; run "
        "`models/evaluate_real_photos.py` on a labelled phone-photo set for that.\n"
    )
    (args.report_dir / "stage2_binary_eval.md").write_text(md, encoding="utf-8")

    print(json.dumps(result, indent=2))
    print(f"\nSaved {json_path}")


if __name__ == "__main__":
    main()
