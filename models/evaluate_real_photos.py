"""
Honest evaluation of Stage 2 on real phone photos.

This is deliberately separate from the crop-validation scripts. You provide a
CSV with one row per photo and a ground-truth freshness label:

    image_path,expected_quality,expected_produce,notes
    C:\\photos\\apple_01.jpg,Fresh,apple,kitchen window
    C:\\photos\\thali_02.jpg,Rotten,,left out overnight

Expected quality accepts fresh/good/healthy and rotten/spoiled/stale/bad/
moldy/decayed. Photos below the confidence threshold are counted as
"Uncertain" (abstentions), never silently forced into Fresh/Rotten.

Usage:
    python models/evaluate_real_photos.py --template real_photos.csv
    python models/evaluate_real_photos.py `
        --manifest real_photos.csv `
        --model models/weights/stage2_14produce.onnx `
        --metadata models/weights/stage2_14produce_metadata.json

The report includes accuracy, per-class precision/recall/F1, a confusion matrix
with an Uncertain column, calibration error, coverage and selective accuracy.
No metric is invented; an empty/invalid manifest exits with an error.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageOps

try:
    import onnxruntime as ort
except ImportError as exc:  # pragma: no cover - environment guard
    print(
        "evaluate_real_photos.py needs onnxruntime:\n"
        "  python -m pip install onnxruntime\n"
        f"Original error: {exc}",
        file=sys.stderr,
    )
    raise SystemExit(2)

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_MODEL = BASE_DIR / "models" / "weights" / "stage2_14produce.onnx"
LEGACY_MODEL = BASE_DIR / "models" / "weights" / "stage2_freshness.onnx"
DEFAULT_REPORT = BASE_DIR / "models" / "reports" / "real_photo_eval.json"
IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
TEMPLATE_HEADER = ["image_path", "expected_quality", "expected_produce", "notes"]
FRESH_WORDS = ("fresh", "good", "healthy", "ripe")
ROTTEN_WORDS = (
    "rotten",
    "spoiled",
    "spoilt",
    "stale",
    "bad",
    "moldy",
    "mouldy",
    "decayed",
    "overripe",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Evaluate Stage 2 on labelled real phone photos."
    )
    parser.add_argument("--manifest", type=Path, default=None)
    parser.add_argument(
        "--template",
        type=Path,
        default=None,
        help="Write a CSV template to this path and exit.",
    )
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument(
        "--metadata",
        type=Path,
        default=None,
        help="Metadata JSON with temperature/classes (auto-detected if omitted).",
    )
    parser.add_argument("--temperature", type=float, default=None)
    parser.add_argument("--threshold", type=float, default=0.65)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument(
        "--tta",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Horizontal-flip TTA (default: on).",
    )
    parser.add_argument(
        "--resize-mode",
        choices=["center-crop", "squash"],
        default="center-crop",
        help="center-crop = resize 256 then crop; squash = resize straight to input.",
    )
    parser.add_argument("--output", type=Path, default=DEFAULT_REPORT)
    return parser.parse_args()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def find_metadata(model_path: Path, explicit: Path | None) -> Path | None:
    if explicit is not None:
        return explicit if explicit.exists() else None
    candidates = [
        model_path.with_name(f"{model_path.stem}_metadata.json"),
        BASE_DIR / "models" / "weights" / "model_metadata.json",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return None


def load_metadata(path: Path | None) -> dict[str, Any]:
    if path is None:
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"[!] Could not read metadata {path}: {exc}")
        return {}
    stage2 = data.get("stage2") if isinstance(data.get("stage2"), dict) else {}
    merged = dict(stage2)
    merged.update({key: value for key, value in data.items() if key != "stage2"})
    return merged


def normalized(text: str) -> str:
    return "".join(character for character in text.lower() if character.isalnum())


def quality_index(value: str, labels: list[str]) -> int | None:
    text = value.strip().lower()
    target = ""
    if any(word in text for word in FRESH_WORDS):
        target = "fresh"
    elif any(word in text for word in ROTTEN_WORDS):
        target = "rotten"
    if not target:
        return None
    for index, label in enumerate(labels):
        if target in label.lower():
            return index
    return None


def produce_index(value: str, labels: list[str]) -> int | None:
    wanted = normalized(value)
    if not wanted:
        return None
    for index, label in enumerate(labels):
        if normalized(label) == wanted:
            return index
    return None


def derive_class_lists(metadata: dict[str, Any]) -> tuple[list[str], list[str]]:
    quality = metadata.get("quality_classes") or metadata.get("classes")
    produce = metadata.get("produce_classes") or []
    if not isinstance(quality, list) or not quality:
        quality = ["Fresh", "Rotten"]
    if not isinstance(produce, list):
        produce = []
    return [str(item) for item in quality], [str(item) for item in produce]


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits.astype(np.float64) / max(temperature, 1e-6)
    scaled -= scaled.max(axis=1, keepdims=True)
    exp = np.exp(scaled)
    return exp / exp.sum(axis=1, keepdims=True)


def prepare_image(path: Path, size: int, mode: str) -> np.ndarray:
    with Image.open(path) as raw:
        image = ImageOps.exif_transpose(raw).convert("RGB")
    if mode == "squash":
        image = image.resize((size, size), Image.Resampling.BICUBIC)
    else:
        width, height = image.size
        scale = 256.0 / max(min(width, height), 1)
        resized = image.resize(
            (max(size, round(width * scale)), max(size, round(height * scale))),
            Image.Resampling.BICUBIC,
        )
        left = max((resized.width - size) // 2, 0)
        top = max((resized.height - size) // 2, 0)
        image = resized.crop((left, top, left + size, top + size))
    array = np.asarray(image, dtype=np.float32) / 255.0
    array = (array - IMAGENET_MEAN) / IMAGENET_STD
    return np.transpose(array, (2, 0, 1))


def confusion_with_uncertain(
    targets: list[int], predictions: list[int], probabilities: np.ndarray, threshold: float
) -> np.ndarray:
    num_classes = probabilities.shape[1]
    matrix = np.zeros((num_classes + 1, num_classes + 1), dtype=np.int64)
    for target, prediction, probability in zip(targets, predictions, probabilities):
        predicted = prediction if probability.max() >= threshold else num_classes
        matrix[int(target), int(predicted)] += 1
    return matrix


def per_class_metrics(matrix: np.ndarray, labels: list[str]) -> list[dict[str, Any]]:
    num_classes = len(labels)
    total = int(matrix[:num_classes].sum())
    results = []
    for index, label in enumerate(labels):
        true_positive = int(matrix[index, index])
        predicted_positive = int(matrix[:num_classes, index].sum())
        support = int(matrix[index, :].sum())
        precision = true_positive / predicted_positive if predicted_positive else 0.0
        recall = true_positive / support if support else 0.0
        f1 = (
            2 * precision * recall / (precision + recall)
            if precision + recall
            else 0.0
        )
        results.append(
            {
                "class": label,
                "support": support,
                "precision": round(precision, 4),
                "recall": round(recall, 4),
                "f1": round(f1, 4),
                "correct": true_positive,
            }
        )
    return results


def calibration_error(
    probabilities: np.ndarray, targets: np.ndarray, bins: int = 10
) -> float:
    if len(targets) == 0:
        return 0.0
    confidence = probabilities.max(axis=1)
    prediction = probabilities.argmax(axis=1)
    edges = np.linspace(0.0, 1.0, bins + 1)
    error = 0.0
    for low, high in zip(edges[:-1], edges[1:]):
        mask = (confidence > low) & (confidence <= high)
        if not mask.any():
            continue
        accuracy = float((prediction[mask] == targets[mask]).mean())
        mean_confidence = float(confidence[mask].mean())
        error += (mask.sum() / len(targets)) * abs(accuracy - mean_confidence)
    return round(error, 4)


def negative_log_likelihood(
    probabilities: np.ndarray, targets: np.ndarray
) -> float:
    if len(targets) == 0:
        return 0.0
    picked = probabilities[np.arange(len(targets)), targets]
    return round(float(-np.log(np.clip(picked, 1e-12, 1.0)).mean()), 4)


def pick_outputs(session: ort.InferenceSession) -> tuple[int, int | None]:
    outputs = session.get_outputs()
    if len(outputs) == 1:
        return 0, None

    quality_index = 0
    for index, output in enumerate(outputs):
        name = output.name.lower()
        if "quality" in name or "fresh" in name:
            quality_index = index
            break
    else:
        # Fall back to the head with fewer classes.
        def last_dim(output: Any) -> int:
            shape = output.shape or []
            return int(shape[-1]) if shape and isinstance(shape[-1], int) else 999

        quality_index = min(range(len(outputs)), key=lambda i: last_dim(outputs[i]))

    produce_index = next(
        (index for index in range(len(outputs)) if index != quality_index), None
    )
    return quality_index, produce_index


def load_manifest(path: Path, quality_labels: list[str]) -> tuple[list[dict[str, Any]], list[str]]:
    if not path.exists():
        raise FileNotFoundError(
            f"Manifest not found: {path}\n"
            "Create one with --template, then fill in image_path and "
            "expected_quality for each real phone photo."
        )
    rows: list[dict[str, Any]] = []
    warnings: list[str] = []
    skipped = Counter()
    base_dir = path.resolve().parent
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"image_path", "expected_quality"}
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            raise ValueError(
                f"CSV must contain {sorted(required)}; got {reader.fieldnames}"
            )
        for line_number, raw in enumerate(reader, start=2):
            image_path = Path((raw.get("image_path") or "").strip())
            if not image_path.is_absolute():
                image_path = base_dir / image_path
            if not image_path.exists():
                skipped["missing_file"] += 1
                warnings.append(f"line {line_number}: missing file {image_path}")
                continue
            index = quality_index(raw.get("expected_quality") or "", quality_labels)
            if index is None:
                skipped["invalid_quality"] += 1
                warnings.append(
                    f"line {line_number}: expected_quality="
                    f"{raw.get('expected_quality')!r} is not Fresh/Rotten"
                )
                continue
            rows.append(
                {
                    "image_path": str(image_path.resolve()),
                    "expected_quality": index,
                    "expected_quality_text": raw.get("expected_quality"),
                    "expected_produce": (raw.get("expected_produce") or "").strip(),
                    "notes": (raw.get("notes") or "").strip(),
                }
            )
    if not rows:
        raise ValueError(
            "No usable rows. Every row needs an existing image_path and a "
            "Fresh/Rotten expected_quality."
        )
    if skipped:
        warnings.append(f"skipped rows: {dict(skipped)}")
    return rows, warnings[:200]


def main() -> int:
    args = parse_args()
    if args.template is not None:
        args.template.parent.mkdir(parents=True, exist_ok=True)
        with args.template.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(TEMPLATE_HEADER)
            writer.writerow(
                ["C:\\photos\\apple_01.jpg", "Fresh", "apple", "example row"]
            )
            writer.writerow(
                ["C:\\photos\\thali_02.jpg", "Rotten", "", "example row"]
            )
        print(f"[+] Wrote template: {args.template}")
        print("Fill one row per photo, then run this script with --manifest.")
        return 0

    if args.manifest is None:
        print(
            "Pass --manifest real_photos.csv (or --template to create one).",
            file=sys.stderr,
        )
        return 2

    model_path = args.model
    if not model_path.exists() and args.model == DEFAULT_MODEL and LEGACY_MODEL.exists():
        print(f"[!] {DEFAULT_MODEL.name} not found; using {LEGACY_MODEL.name}.")
        model_path = LEGACY_MODEL
    if not model_path.exists():
        print(f"[!] Model not found: {model_path}", file=sys.stderr)
        return 2

    metadata_path = find_metadata(model_path, args.metadata)
    metadata = load_metadata(metadata_path)
    quality_labels, produce_labels = derive_class_lists(metadata)
    temperature = args.temperature
    if temperature is None:
        temperature = float(metadata.get("temperature") or 1.0)
        if temperature == 1.0:
            print(
                "[!] No temperature in metadata and none passed; using T=1.0. "
                "Confidence will be less calibrated."
            )
    if not (0.01 <= temperature <= 20.0):
        print(f"[!] Refusing invalid temperature {temperature}", file=sys.stderr)
        return 2

    try:
        rows, warnings = load_manifest(args.manifest, quality_labels)
    except (FileNotFoundError, ValueError) as exc:
        print(f"[!] {exc}", file=sys.stderr)
        return 2

    session = ort.InferenceSession(
        str(model_path), providers=["CPUExecutionProvider"]
    )
    input_meta = session.get_inputs()[0]
    input_name = input_meta.name
    shape = input_meta.shape
    size = int(shape[2]) if len(shape) >= 4 and isinstance(shape[2], int) else 224
    quality_output, produce_output = pick_outputs(session)
    print(f"[+] Model: {model_path}")
    print(
        f"[+] Input: {size}px | outputs={len(session.get_outputs())} | "
        f"temperature={temperature} | threshold={args.threshold} | TTA={args.tta}"
    )
    print(f"[+] Rows: {len(rows)} | classes: {quality_labels}")

    started = time.time()
    quality_targets: list[int] = []
    quality_predictions: list[int] = []
    quality_probabilities: list[np.ndarray] = []
    produce_targets: list[int | None] = []
    produce_predictions: list[int | None] = []
    per_row: list[dict[str, Any]] = []

    for start in range(0, len(rows), args.batch_size):
        batch_rows = rows[start : start + args.batch_size]
        images = np.stack(
            [
                prepare_image(Path(row["image_path"]), size, args.resize_mode)
                for row in batch_rows
            ]
        ).astype(np.float32)
        feeds = {input_name: images}
        outputs = session.run(None, feeds)
        quality_logits = np.asarray(outputs[quality_output])
        produce_logits = (
            np.asarray(outputs[produce_output])
            if produce_output is not None
            else None
        )
        if args.tta:
            flipped = np.ascontiguousarray(images[:, :, :, ::-1])
            flipped_outputs = session.run(None, {input_name: flipped})
            quality_probability = (
                softmax(quality_logits, temperature)
                + softmax(np.asarray(flipped_outputs[quality_output]), temperature)
            ) / 2.0
            if produce_logits is not None and produce_output is not None:
                produce_logits = (
                    softmax(produce_logits)
                    + softmax(np.asarray(flipped_outputs[produce_output]))
                ) / 2.0
        else:
            quality_probability = softmax(quality_logits, temperature)

        quality_predictions.extend(quality_probability.argmax(axis=1).tolist())
        quality_probabilities.extend(list(quality_probability))
        for offset, row in enumerate(batch_rows):
            target = int(row["expected_quality"])
            quality_targets.append(target)
            probability = quality_probability[offset]
            confidence = float(probability.max())
            predicted = int(probability.argmax())
            uncertain = confidence < args.threshold
            expected_produce = row["expected_produce"]
            produce_target = (
                produce_index(expected_produce, produce_labels)
                if expected_produce and produce_labels
                else None
            )
            produce_prediction = None
            produce_confidence = None
            if produce_logits is not None:
                produce_probability = (
                    produce_logits[offset]
                    if args.tta
                    else softmax(np.asarray([produce_logits[offset]]))[0]
                )
                produce_prediction = int(np.argmax(produce_probability))
                produce_confidence = float(np.max(produce_probability))
            produce_targets.append(produce_target)
            produce_predictions.append(produce_prediction)
            per_row.append(
                {
                    "image_path": row["image_path"],
                    "expected": quality_labels[target],
                    "predicted": quality_labels[predicted],
                    "confidence": round(confidence, 4),
                    "uncertain": uncertain,
                    "expected_produce": expected_produce or None,
                    "predicted_produce": (
                        produce_labels[produce_prediction]
                        if produce_prediction is not None
                        and 0 <= produce_prediction < len(produce_labels)
                        else None
                    ),
                    "produce_confidence": (
                        round(produce_confidence, 4)
                        if produce_confidence is not None
                        else None
                    ),
                }
            )

    targets_array = np.asarray(quality_targets)
    probabilities_array = np.asarray(quality_probabilities)
    predictions_array = probabilities_array.argmax(axis=1)
    matrix = confusion_with_uncertain(
        quality_targets, quality_predictions, probabilities_array, args.threshold
    )
    per_class = per_class_metrics(matrix, quality_labels)
    covered = probabilities_array.max(axis=1) >= args.threshold
    coverage = float(covered.mean())
    selective_accuracy = (
        float((predictions_array[covered] == targets_array[covered]).mean())
        if covered.any()
        else 0.0
    )
    # Deployed accuracy counts an abstention as an error, matching the
    # "never silently force a verdict" product rule.
    deployed_correct = int(
        sum(matrix[index, index] for index in range(len(quality_labels)))
    )
    accuracy = float(deployed_correct / len(rows))
    forced_accuracy = float((predictions_array == targets_array).mean())
    macro_f1 = float(np.mean([item["f1"] for item in per_class]))

    produce_pairs = [
        (target, prediction)
        for target, prediction in zip(produce_targets, produce_predictions)
        if target is not None and prediction is not None
    ]
    produce_accuracy = (
        float(np.mean([target == prediction for target, prediction in produce_pairs]))
        if produce_pairs
        else None
    )

    report = {
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "model": str(model_path),
        "model_sha256": sha256_file(model_path),
        "metadata": str(metadata_path) if metadata_path else None,
        "manifest": str(args.manifest.resolve()),
        "manifest_sha256": sha256_file(args.manifest.resolve()),
        "num_images": len(rows),
        "quality_classes": quality_labels,
        "produce_classes": produce_labels,
        "temperature": temperature,
        "threshold": args.threshold,
        "tta": args.tta,
        "resize_mode": args.resize_mode,
        "accuracy_with_abstention": round(accuracy, 4),
        "forced_accuracy": round(forced_accuracy, 4),
        "macro_f1": round(macro_f1, 4),
        "per_class": per_class,
        "confusion_matrix_with_uncertain": matrix.tolist(),
        "confusion_matrix_note": (
            "Rows = actual Fresh/Rotten; columns = predicted Fresh/Rotten then "
            "Uncertain. Last row is unused."
        ),
        "nll": negative_log_likelihood(probabilities_array, targets_array),
        "ece_10bin": calibration_error(probabilities_array, targets_array),
        "coverage": round(coverage, 4),
        "selective_accuracy": round(selective_accuracy, 4),
        "uncertain_count": int((~covered).sum()),
        "uncertain_rate": round(float((~covered).mean()), 4),
        "produce_accuracy": (
            round(produce_accuracy, 4) if produce_accuracy is not None else None
        ),
        "produce_labelled_rows": len(produce_pairs),
        "warnings": warnings,
        "rows": per_row,
        "elapsed_seconds": round(time.time() - started, 2),
        "honesty_note": (
            "This report measures only the rows you supplied. It is not a "
            "benchmark of all phone cameras, lighting conditions or foods."
        ),
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    markdown_path = args.output.with_suffix(".md")
    lines = [
        "# Real-phone Stage 2 evaluation",
        "",
        f"- Model: `{model_path.name}`",
        f"- Images: {len(rows)}",
        f"- Temperature: {temperature} | Threshold: {args.threshold} | TTA: {args.tta}",
        "",
        "| Metric | Value |",
        "| :--- | ---: |",
        f"| Accuracy (abstentions counted as errors) | {accuracy:.4f} |",
        f"| Forced-choice accuracy | {forced_accuracy:.4f} |",
        f"| Macro F1 | {macro_f1:.4f} |",
        f"| Coverage at threshold | {coverage:.4f} |",
        f"| Selective accuracy | {selective_accuracy:.4f} |",
        f"| NLL | {report['nll']:.4f} |",
        f"| ECE (10 bins) | {report['ece_10bin']:.4f} |",
    ]
    if produce_accuracy is not None:
        lines.append(f"| Produce accuracy | {produce_accuracy:.4f} |")
    lines.extend(
        [
            "",
            "| Class | Support | Precision | Recall | F1 |",
            "| :--- | ---: | ---: | ---: | ---: |",
        ]
    )
    for item in per_class:
        lines.append(
            f"| {item['class']} | {item['support']} | {item['precision']:.4f} | "
            f"{item['recall']:.4f} | {item['f1']:.4f} |"
        )
    lines.extend(
        [
            "",
            f"Confusion matrix (with Uncertain column): `{matrix.tolist()}`",
            "",
            "Abstentions are counted as errors in accuracy/recall, so a model "
            "cannot look better by refusing hard photos. Selective accuracy is "
            "reported separately on the covered subset.",
            "",
        ]
    )
    markdown_path.write_text("\n".join(lines), encoding="utf-8")
    print(
        f"[+] Accuracy (abstentions as errors) {accuracy:.4f} | "
        f"forced {forced_accuracy:.4f} | macro F1 {macro_f1:.4f} | "
        f"coverage {coverage:.4f} | selective {selective_accuracy:.4f}"
    )
    print(f"[+] JSON: {args.output}")
    print(f"[+] Markdown: {markdown_path}")
    if warnings:
        print(f"[!] {len(warnings)} warning(s); see the report.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
