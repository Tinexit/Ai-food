"""
Stage 2: EfficientNetV2-S multi-task training on 14-produce crops.

Input is the manifest written by `prepare_stage2_14produce.py`:

    image_path,split,produce,quality,class_name,group,source

The script trains two heads on one backbone (freshness + produce type), checks
group leakage, calibrates freshness confidence with temperature scaling on the
validation split, evaluates the held-out test split once, and writes a
checkpoint plus honest JSON/Markdown reports.

It does not fabricate metrics. If torch/torchvision are missing it exits with
instructions instead of falling back to a fake model.

Typical run:
    python models/train_stage2_14produce.py `
        --manifest datasets/processed/stage2_14produce/manifest.csv `
        --epochs 25 --batch-size 16 --device cpu --threads 4

Smoke run on the local 3-produce data:
    python models/prepare_stage2_14produce.py `
        --root datasets/processed/classification_split `
        --output-dir datasets/processed/stage2_14produce_smoke
    python models/train_stage2_14produce.py `
        --manifest datasets/processed/stage2_14produce_smoke/manifest.csv `
        --epochs 1 --batch-size 8 --limit-train 64 --limit-eval 32
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import random
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from torch.utils.data import DataLoader, Dataset
    from torchvision import transforms
except ImportError as exc:  # pragma: no cover - environment guard
    print(
        "Stage 2 training needs PyTorch and torchvision.\n"
        "Install the training extras, for example:\n"
        "  python -m pip install -r models/requirements-train.txt\n"
        f"Original error: {exc}",
        file=sys.stderr,
    )
    raise SystemExit(2)

try:
    from stage2_model import (
        IMAGENET_MEAN,
        IMAGENET_STD,
        INPUT_SIZE,
        build_stage2_model,
        count_parameters,
        unfreeze_last_blocks,
    )
except ImportError:  # running from the repository root
    from models.stage2_model import (  # type: ignore
        IMAGENET_MEAN,
        IMAGENET_STD,
        INPUT_SIZE,
        build_stage2_model,
        count_parameters,
        unfreeze_last_blocks,
    )

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_MANIFEST = BASE_DIR / "datasets" / "processed" / "stage2_14produce" / "manifest.csv"
DEFAULT_CHECKPOINT = BASE_DIR / "models" / "weights" / "stage2_14produce_best.pt"
DEFAULT_REPORT_DIR = BASE_DIR / "models" / "reports"
SPLITS = ("train", "val", "test")


# ---------------------------------------------------------------------------
# Small metric helpers (no sklearn dependency)
# ---------------------------------------------------------------------------


def confusion_matrix(y_true: np.ndarray, y_pred: np.ndarray, num_classes: int) -> np.ndarray:
    matrix = np.zeros((num_classes, num_classes), dtype=np.int64)
    for target, prediction in zip(y_true, y_pred):
        matrix[int(target), int(prediction)] += 1
    return matrix


def prf_from_confusion(matrix: np.ndarray, labels: list[str]) -> dict[str, Any]:
    total = int(matrix.sum())
    per_class = []
    f1_scores = []
    for index, label in enumerate(labels):
        true_positive = int(matrix[index, index])
        predicted_positive = int(matrix[:, index].sum())
        actual_positive = int(matrix[index, :].sum())
        precision = true_positive / predicted_positive if predicted_positive else 0.0
        recall = true_positive / actual_positive if actual_positive else 0.0
        f1 = (
            2 * precision * recall / (precision + recall)
            if precision + recall
            else 0.0
        )
        f1_scores.append(f1)
        per_class.append(
            {
                "class": label,
                "support": actual_positive,
                "precision": round(precision, 4),
                "recall": round(recall, 4),
                "f1": round(f1, 4),
            }
        )
    accuracy = float(np.trace(matrix) / total) if total else 0.0
    return {
        "accuracy": round(accuracy, 4),
        "macro_f1": round(float(np.mean(f1_scores)) if f1_scores else 0.0, 4),
        "per_class": per_class,
        "confusion_matrix": matrix.tolist(),
        "num_samples": total,
    }


def expected_calibration_error(
    probabilities: np.ndarray, targets: np.ndarray, bins: int = 10
) -> float:
    confidences = probabilities.max(axis=1)
    predictions = probabilities.argmax(axis=1)
    edges = np.linspace(0.0, 1.0, bins + 1)
    error = 0.0
    total = len(targets)
    if total == 0:
        return 0.0
    for low, high in zip(edges[:-1], edges[1:]):
        mask = (confidences > low) & (confidences <= high)
        if not mask.any():
            continue
        accuracy = float((predictions[mask] == targets[mask]).mean())
        confidence = float(confidences[mask].mean())
        error += (mask.sum() / total) * abs(accuracy - confidence)
    return round(error, 4)


def negative_log_likelihood(
    probabilities: np.ndarray, targets: np.ndarray
) -> float:
    if len(targets) == 0:
        return 0.0
    picked = probabilities[np.arange(len(targets)), targets]
    return round(float(-np.log(np.clip(picked, 1e-12, 1.0)).mean()), 4)


def fit_temperature(logits: np.ndarray, targets: np.ndarray) -> float:
    """Fit a single temperature on validation logits with LBFGS."""
    logits_tensor = torch.tensor(logits, dtype=torch.float64)
    target_tensor = torch.tensor(targets, dtype=torch.long)
    log_temperature = torch.zeros(1, dtype=torch.float64, requires_grad=True)
    optimizer = torch.optim.LBFGS([log_temperature], lr=0.1, max_iter=75)

    def closure() -> torch.Tensor:
        optimizer.zero_grad()
        temperature = torch.exp(log_temperature).clamp(0.05, 10.0)
        loss = F.cross_entropy(logits_tensor / temperature, target_tensor)
        loss.backward()
        return loss

    optimizer.step(closure)
    return round(float(torch.exp(log_temperature).clamp(0.05, 10.0).item()), 4)


def softmax_numpy(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits / max(temperature, 1e-6)
    scaled = scaled - scaled.max(axis=1, keepdims=True)
    exp = np.exp(scaled)
    return exp / exp.sum(axis=1, keepdims=True)


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------


class ManifestDataset(Dataset):
    def __init__(
        self,
        records: list[dict[str, Any]],
        quality_to_index: dict[str, int],
        produce_to_index: dict[str, int],
        transform: Any,
    ) -> None:
        self.records = records
        self.quality_to_index = quality_to_index
        self.produce_to_index = produce_to_index
        self.transform = transform

    def __len__(self) -> int:
        return len(self.records)

    def __getitem__(self, index: int) -> tuple[torch.Tensor, int, int]:
        record = self.records[index]
        image = Image.open(record["image_path"]).convert("RGB")
        tensor = self.transform(image)
        return (
            tensor,
            self.quality_to_index[record["quality"]],
            self.produce_to_index[record["produce"]],
        )


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_manifest(
    manifest_path: Path, limit_train: int, limit_eval: int
) -> tuple[dict[str, list[dict[str, str]]], list[str], list[str]]:
    if not manifest_path.exists():
        raise FileNotFoundError(
            f"Manifest not found: {manifest_path}\n"
            "Run models/prepare_stage2_14produce.py first."
        )
    with manifest_path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    required = {"image_path", "split", "produce", "quality", "group"}
    if not rows or not required.issubset(rows[0]):
        raise ValueError(
            f"Manifest must contain columns {sorted(required)}; got "
            f"{sorted(rows[0]) if rows else 'no rows'}"
        )

    valid_rows = []
    missing = 0
    for row in rows:
        split = row["split"].strip().lower()
        if split not in SPLITS:
            continue
        if not Path(row["image_path"]).exists():
            missing += 1
            continue
        row["split"] = split
        row["produce"] = row["produce"].strip().lower()
        row["quality"] = row["quality"].strip().lower()
        valid_rows.append(row)
    if missing:
        print(f"[!] Skipped {missing} manifest rows whose image file is missing.")

    by_split: dict[str, list[dict[str, str]]] = {split: [] for split in SPLITS}
    for row in valid_rows:
        by_split[row["split"]].append(row)
    if limit_train:
        by_split["train"] = by_split["train"][:limit_train]
    if limit_eval:
        by_split["val"] = by_split["val"][:limit_eval]
        by_split["test"] = by_split["test"][:limit_eval]
    if not by_split["train"]:
        raise ValueError("Training split is empty.")

    produce_classes = sorted({row["produce"] for row in valid_rows})
    quality_classes = sorted({row["quality"] for row in valid_rows})
    if len(quality_classes) != 2:
        raise ValueError(
            f"Freshness head needs exactly two quality classes, got {quality_classes}"
        )

    group_splits: dict[str, set[str]] = {}
    for row in valid_rows:
        group_splits.setdefault(row["group"], set()).add(row["split"])
    leaking = {group: splits for group, splits in group_splits.items() if len(splits) > 1}
    if leaking:
        examples = list(leaking.items())[:5]
        raise ValueError(
            "Manifest leaks groups across splits; refusing to train. "
            f"Examples: {examples}"
        )

    return by_split, produce_classes, quality_classes


def build_transforms() -> tuple[Any, Any]:
    train_transform = transforms.Compose(
        [
            transforms.RandomResizedCrop(
                INPUT_SIZE, scale=(0.65, 1.0), ratio=(0.8, 1.25)
            ),
            transforms.RandomHorizontalFlip(),
            transforms.RandomVerticalFlip(p=0.1),
            transforms.ColorJitter(
                brightness=0.25, contrast=0.25, saturation=0.25, hue=0.05
            ),
            transforms.RandAugment(num_ops=2, magnitude=9),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
            transforms.RandomErasing(p=0.15, scale=(0.02, 0.15)),
        ]
    )
    eval_transform = transforms.Compose(
        [
            transforms.Resize(256, interpolation=transforms.InterpolationMode.BICUBIC),
            transforms.CenterCrop(INPUT_SIZE),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ]
    )
    return train_transform, eval_transform


# ---------------------------------------------------------------------------
# Evaluation
# ---------------------------------------------------------------------------


@torch.no_grad()
def collect_outputs(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
    tta: bool,
    max_batches: int | None = None,
) -> dict[str, np.ndarray]:
    model.eval()
    quality_logits: list[np.ndarray] = []
    produce_logits: list[np.ndarray] = []
    quality_targets: list[np.ndarray] = []
    produce_targets: list[np.ndarray] = []
    for batch_index, (images, quality, produce) in enumerate(loader):
        if max_batches is not None and batch_index >= max_batches:
            break
        images = images.to(device, non_blocking=True)
        q_logits, p_logits = model(images)
        if tta:
            q_flip, p_flip = model(torch.flip(images, dims=[3]))
            q_prob = (F.softmax(q_logits, dim=1) + F.softmax(q_flip, dim=1)) / 2
            p_prob = (F.softmax(p_logits, dim=1) + F.softmax(p_flip, dim=1)) / 2
            q_logits = torch.log(q_prob.clamp_min(1e-8))
            p_logits = torch.log(p_prob.clamp_min(1e-8))
        quality_logits.append(q_logits.detach().cpu().double().numpy())
        produce_logits.append(p_logits.detach().cpu().double().numpy())
        quality_targets.append(quality.numpy())
        produce_targets.append(produce.numpy())
    if not quality_logits:
        raise ValueError("No batches were evaluated.")
    return {
        "quality_logits": np.concatenate(quality_logits),
        "produce_logits": np.concatenate(produce_logits),
        "quality_targets": np.concatenate(quality_targets),
        "produce_targets": np.concatenate(produce_targets),
    }


def evaluate_split(
    outputs: dict[str, np.ndarray],
    quality_labels: list[str],
    produce_labels: list[str],
    temperature: float,
    threshold: float,
) -> dict[str, Any]:
    quality_probabilities = softmax_numpy(outputs["quality_logits"], temperature)
    produce_probabilities = softmax_numpy(outputs["produce_logits"], 1.0)
    quality_predictions = quality_probabilities.argmax(axis=1)
    produce_predictions = produce_probabilities.argmax(axis=1)
    quality_targets = outputs["quality_targets"]
    produce_targets = outputs["produce_targets"]

    quality_matrix = confusion_matrix(
        quality_targets, quality_predictions, len(quality_labels)
    )
    produce_matrix = confusion_matrix(
        produce_targets, produce_predictions, len(produce_labels)
    )
    quality_metrics = prf_from_confusion(quality_matrix, quality_labels)
    produce_metrics = prf_from_confusion(produce_matrix, produce_labels)

    confidences = quality_probabilities.max(axis=1)
    covered = confidences >= threshold
    covered_count = int(covered.sum())
    selective_accuracy = (
        float((quality_predictions[covered] == quality_targets[covered]).mean())
        if covered_count
        else 0.0
    )
    per_produce = []
    for index, produce_name in enumerate(produce_labels):
        mask = produce_targets == index
        if not mask.any():
            continue
        per_produce.append(
            {
                "produce": produce_name,
                "support": int(mask.sum()),
                "freshness_accuracy": round(
                    float((quality_predictions[mask] == quality_targets[mask]).mean()), 4
                ),
                "confidence_mean": round(float(confidences[mask].mean()), 4),
            }
        )

    return {
        "quality": {
            **quality_metrics,
            "nll": negative_log_likelihood(quality_probabilities, quality_targets),
            "ece_10bin": expected_calibration_error(
                quality_probabilities, quality_targets
            ),
            "temperature": temperature,
            "confidence_threshold": threshold,
            "coverage": round(float(covered.mean()), 4),
            "selective_accuracy": round(selective_accuracy, 4),
            "uncertain_count": int(len(covered) - covered_count),
            "uncertain_rate": round(float(1.0 - covered.mean()), 4),
        },
        "produce": {
            **produce_metrics,
            "confidence_mean": round(
                float(produce_probabilities.max(axis=1).mean()), 4
            ),
        },
        "per_produce_freshness": per_produce,
    }


def quick_validation(
    model: nn.Module,
    loader: DataLoader,
    device: torch.device,
) -> tuple[float, float, float]:
    outputs = collect_outputs(model, loader, device, tta=False)
    probabilities = softmax_numpy(outputs["quality_logits"], 1.0)
    predictions = probabilities.argmax(axis=1)
    targets = outputs["quality_targets"]
    matrix = confusion_matrix(targets, predictions, probabilities.shape[1])
    metrics = prf_from_confusion(matrix, [str(i) for i in range(probabilities.shape[1])])
    produce_predictions = outputs["produce_logits"].argmax(axis=1)
    produce_accuracy = float(
        (produce_predictions == outputs["produce_targets"]).mean()
    )
    return (
        float(metrics["accuracy"]),
        float(metrics["macro_f1"]),
        produce_accuracy,
    )


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------


def write_markdown_report(
    report: dict[str, Any], path: Path, split: str
) -> None:
    quality = report["quality"]
    produce = report["produce"]
    lines = [
        f"# Stage 2 EfficientNetV2-S — {split} report",
        "",
        f"- Model: `efficientnet_v2_s` multi-task (freshness + produce)",
        f"- Input: {INPUT_SIZE}×{INPUT_SIZE} RGB",
        f"- Manifest: `{report['manifest']}`",
        f"- Checkpoint: `{report['checkpoint']}`",
        f"- Temperature: **{quality['temperature']}** (fitted on validation only)",
        f"- TTA: **{report['tta']}**",
        f"- Decision threshold: **{quality['confidence_threshold']}**",
        "",
        "## Freshness",
        "",
        "| Metric | Value |",
        "| :--- | :---: |",
        f"| Accuracy | **{quality['accuracy']:.4f}** |",
        f"| Macro F1 | **{quality['macro_f1']:.4f}** |",
        f"| NLL | {quality['nll']:.4f} |",
        f"| ECE (10 bins) | {quality['ece_10bin']:.4f} |",
        f"| Coverage at threshold | {quality['coverage']:.4f} |",
        f"| Selective accuracy | {quality['selective_accuracy']:.4f} |",
        f"| Uncertain rate | {quality['uncertain_rate']:.4f} |",
        "",
        "| Class | Support | Precision | Recall | F1 |",
        "| :--- | ---: | ---: | ---: | ---: |",
    ]
    for item in quality["per_class"]:
        lines.append(
            f"| {item['class']} | {item['support']} | {item['precision']:.4f} | "
            f"{item['recall']:.4f} | {item['f1']:.4f} |"
        )
    lines.extend(
        [
            "",
            f"Confusion matrix: `{quality['confusion_matrix']}`",
            "",
            "## Produce type (auxiliary head)",
            "",
            f"- Accuracy: **{produce['accuracy']:.4f}**, macro F1: **{produce['macro_f1']:.4f}**",
            f"- Mean confidence: {produce['confidence_mean']:.4f}",
            "",
        ]
    )
    if report.get("per_produce_freshness"):
        lines.extend(
            [
                "| Produce | Support | Freshness accuracy | Mean confidence |",
                "| :--- | ---: | ---: | ---: |",
            ]
        )
        for item in report["per_produce_freshness"]:
            lines.append(
                f"| {item['produce']} | {item['support']} | "
                f"{item['freshness_accuracy']:.4f} | {item['confidence_mean']:.4f} |"
            )
        lines.append("")
    lines.extend(
        [
            "## Honesty notes",
            "",
            "- Metrics come from the grouped split in the manifest; no value is hard-coded.",
            "- Validation/test crops are not real-phone photos. Run "
            "`evaluate_real_photos.py` on your own labelled phone photos before "
            "claiming field accuracy.",
            "- If fewer than 14 produce types are present, the produce head covers "
            "only the types listed above.",
            "",
        ]
    )
    path.write_text("\n".join(lines), encoding="utf-8")


# ---------------------------------------------------------------------------
# Training
# ---------------------------------------------------------------------------


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train EfficientNetV2-S Stage 2.")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--checkpoint", type=Path, default=DEFAULT_CHECKPOINT)
    parser.add_argument("--report-dir", type=Path, default=DEFAULT_REPORT_DIR)
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--weight-decay", type=float, default=1e-4)
    parser.add_argument("--dropout", type=float, default=0.3)
    parser.add_argument(
        "--device", default="auto", help="auto, cpu, cuda, or cuda:0"
    )
    parser.add_argument("--threads", type=int, default=4, help="CPU threads")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--freeze-epochs",
        type=int,
        default=2,
        help="Epochs with only the heads trainable (default: 2).",
    )
    parser.add_argument(
        "--unfreeze-blocks",
        type=int,
        default=3,
        help="Last feature blocks to unfreeze after --freeze-epochs (default: 3).",
    )
    parser.add_argument("--patience", type=int, default=6)
    parser.add_argument("--produce-loss-weight", type=float, default=0.5)
    parser.add_argument("--label-smoothing", type=float, default=0.05)
    parser.add_argument("--threshold", type=float, default=0.65)
    parser.add_argument(
        "--tta",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Horizontal-flip TTA for the final val/test evaluation.",
    )
    parser.add_argument("--skip-test", action="store_true")
    parser.add_argument(
        "--limit-train", type=int, default=0, help="Debug: cap training images."
    )
    parser.add_argument(
        "--limit-eval", type=int, default=0, help="Debug: cap val/test images."
    )
    return parser.parse_args()


def resolve_device(name: str) -> torch.device:
    if name == "auto":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    device = torch.device(name)
    if device.type == "cuda" and not torch.cuda.is_available():
        print("[!] CUDA requested but unavailable; falling back to CPU.")
        return torch.device("cpu")
    return device


def main() -> int:
    args = parse_args()
    if args.threads > 0:
        torch.set_num_threads(args.threads)
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    manifest_path = args.manifest.resolve()
    try:
        by_split, produce_classes, quality_classes = load_manifest(
            manifest_path, args.limit_train, args.limit_eval
        )
    except (FileNotFoundError, ValueError) as exc:
        print(f"[!] {exc}", file=sys.stderr)
        return 2

    if len(produce_classes) < 14:
        print(
            "[!] Manifest has only "
            + ", ".join(produce_classes)
            + f" ({len(produce_classes)} produce types), not 14. "
            "Training will proceed honestly on what exists."
        )

    quality_to_index = {name: index for index, name in enumerate(quality_classes)}
    produce_to_index = {name: index for index, name in enumerate(produce_classes)}
    train_transform, eval_transform = build_transforms()
    datasets = {
        split: ManifestDataset(
            by_split[split],
            quality_to_index,
            produce_to_index,
            train_transform if split == "train" else eval_transform,
        )
        for split in SPLITS
        if by_split[split]
    }
    if "val" not in datasets:
        print("[!] Validation split is empty; cannot calibrate or select a model.", file=sys.stderr)
        return 2

    loader_kwargs: dict[str, Any] = {
        "batch_size": args.batch_size,
        "num_workers": args.workers,
        "pin_memory": torch.cuda.is_available(),
    }
    if args.workers > 0:
        loader_kwargs["persistent_workers"] = True
    train_loader = DataLoader(
        datasets["train"], shuffle=True, drop_last=False, **loader_kwargs
    )
    val_loader = DataLoader(datasets["val"], shuffle=False, **loader_kwargs)
    test_loader = (
        DataLoader(datasets["test"], shuffle=False, **loader_kwargs)
        if "test" in datasets
        else None
    )

    device = resolve_device(args.device)
    model = build_stage2_model(
        num_produce=len(produce_classes),
        num_quality=len(quality_classes),
        dropout=args.dropout,
        pretrained=True,
    ).to(device)
    unfreeze_last_blocks(model, 0)
    total_parameters, trainable_parameters = count_parameters(model)

    print("=" * 78)
    print(" STAGE 2 — EfficientNetV2-S multi-task")
    print(f" Device: {device} | threads: {args.threads}")
    print(f" Produce classes ({len(produce_classes)}): {', '.join(produce_classes)}")
    print(f" Quality classes: {quality_classes}")
    print(
        " Images: "
        + ", ".join(f"{split}={len(datasets[split])}" for split in datasets)
    )
    print(f" Parameters: {total_parameters:,} total, {trainable_parameters:,} trainable")
    print("=" * 78)

    quality_counts = np.bincount(
        [quality_to_index[row["quality"]] for row in by_split["train"]],
        minlength=len(quality_classes),
    )
    produce_counts = np.bincount(
        [produce_to_index[row["produce"]] for row in by_split["train"]],
        minlength=len(produce_classes),
    )
    if (quality_counts == 0).any() or (produce_counts == 0).any():
        print(
            "[!] At least one class has no training images. Re-run the prepare "
            "script with more data or a different split seed.",
            file=sys.stderr,
        )
        return 2
    quality_weights = torch.tensor(
        quality_counts.sum() / (len(quality_counts) * quality_counts),
        dtype=torch.float32,
        device=device,
    )
    produce_weights = torch.tensor(
        produce_counts.sum() / (len(produce_counts) * produce_counts),
        dtype=torch.float32,
        device=device,
    )

    quality_criterion = nn.CrossEntropyLoss(
        weight=quality_weights, label_smoothing=args.label_smoothing
    )
    produce_criterion = nn.CrossEntropyLoss(
        weight=produce_weights, label_smoothing=args.label_smoothing
    )
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=args.lr, weight_decay=args.weight_decay
    )
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
        optimizer, T_max=max(args.epochs, 1)
    )

    best_score = -1.0
    best_epoch = 0
    best_state: dict[str, torch.Tensor] | None = None
    epochs_without_improvement = 0
    started = time.time()
    history: list[dict[str, Any]] = []

    for epoch in range(1, args.epochs + 1):
        if epoch == args.freeze_epochs + 1:
            unfreeze_last_blocks(model, args.unfreeze_blocks)
            _, trainable_parameters = count_parameters(model)
            print(
                f"[+] Unfroze last {args.unfreeze_blocks} blocks: "
                f"{trainable_parameters:,} trainable parameters"
            )
        model.train()
        running_loss = 0.0
        seen = 0
        epoch_started = time.time()
        for images, quality, produce in train_loader:
            images = images.to(device, non_blocking=True)
            quality = quality.to(device, non_blocking=True)
            produce = produce.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            quality_logits, produce_logits = model(images)
            loss = quality_criterion(quality_logits, quality) + (
                args.produce_loss_weight * produce_criterion(produce_logits, produce)
            )
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=5.0)
            optimizer.step()
            running_loss += float(loss.item()) * images.size(0)
            seen += images.size(0)
        scheduler.step()
        train_loss = running_loss / max(seen, 1)
        val_accuracy, val_f1, produce_accuracy = quick_validation(
            model, val_loader, device
        )
        # Freshness is the product decision, so it carries the main weight.
        score = val_f1 + 0.25 * produce_accuracy
        history.append(
            {
                "epoch": epoch,
                "train_loss": round(train_loss, 4),
                "val_accuracy": val_accuracy,
                "val_macro_f1": val_f1,
                "val_produce_accuracy": round(produce_accuracy, 4),
                "score": round(score, 4),
                "seconds": round(time.time() - epoch_started, 1),
            }
        )
        print(
            f"Epoch {epoch:02d}/{args.epochs} | loss {train_loss:.4f} | "
            f"val acc {val_accuracy:.4f} | val macro F1 {val_f1:.4f} | "
            f"produce acc {produce_accuracy:.4f} | "
            f"{history[-1]['seconds']:.0f}s"
        )
        if score > best_score:
            best_score = score
            best_epoch = epoch
            best_state = {
                key: value.detach().cpu().clone()
                for key, value in model.state_dict().items()
            }
            epochs_without_improvement = 0
        else:
            epochs_without_improvement += 1
            if epochs_without_improvement >= args.patience:
                print(f"[+] Early stop after {args.patience} epochs without improvement.")
                break

    if best_state is None:
        print("[!] Training did not produce a checkpoint.", file=sys.stderr)
        return 2
    model.load_state_dict(best_state)
    model.eval()
    print(f"[+] Best epoch: {best_epoch} (selection score {best_score:.4f})")

    val_outputs = collect_outputs(model, val_loader, device, tta=False)
    temperature = fit_temperature(
        val_outputs["quality_logits"], val_outputs["quality_targets"]
    )
    print(f"[+] Fitted temperature on validation: {temperature}")

    args.checkpoint.parent.mkdir(parents=True, exist_ok=True)
    args.report_dir.mkdir(parents=True, exist_ok=True)
    checkpoint = {
        "format": "stage2_multitask_v1",
        "model_name": "efficientnet_v2_s",
        "state_dict": best_state,
        "quality_classes": quality_classes,
        "produce_classes": produce_classes,
        "input_size": INPUT_SIZE,
        "temperature": temperature,
        "best_epoch": best_epoch,
        "trained_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "manifest": str(manifest_path),
        "manifest_sha256": sha256_file(manifest_path),
        "args": vars(args),
        "history": history,
        "selection_score": round(best_score, 4),
        "notes": [
            "temperature fitted on the validation split only",
            "test split evaluated once after model selection",
        ],
    }
    torch.save(checkpoint, args.checkpoint)
    print(f"[+] Saved checkpoint: {args.checkpoint}")

    final_reports: dict[str, Any] = {}
    eval_targets = [("val", val_loader)]
    if test_loader is not None and not args.skip_test:
        eval_targets.append(("test", test_loader))
    for split, loader in eval_targets:
        outputs = collect_outputs(model, loader, device, tta=args.tta)
        report = evaluate_split(
            outputs,
            quality_classes,
            produce_classes,
            temperature,
            args.threshold,
        )
        report.update(
            {
                "split": split,
                "tta": args.tta,
                "manifest": str(manifest_path),
                "checkpoint": str(args.checkpoint),
                "temperature_fitted_on": "val (non-TTA logits)",
                "model": "efficientnet_v2_s_multitask",
                "input_size": INPUT_SIZE,
                "produce_classes": produce_classes,
                "quality_classes": quality_classes,
            }
        )
        final_reports[split] = report
        json_path = args.report_dir / f"stage2_14produce_{split}.json"
        json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        markdown_path = args.report_dir / f"stage2_14produce_{split}.md"
        write_markdown_report(report, markdown_path, split)
        print(
            f"[+] {split}: freshness acc {report['quality']['accuracy']:.4f}, "
            f"macro F1 {report['quality']['macro_f1']:.4f}, "
            f"produce acc {report['produce']['accuracy']:.4f}"
        )
        print(f"    {json_path}")
        print(f"    {markdown_path}")

    summary_path = args.report_dir / "stage2_14produce_training_summary.json"
    summary = {
        "checkpoint": str(args.checkpoint),
        "checkpoint_sha256": sha256_file(args.checkpoint),
        "best_epoch": best_epoch,
        "temperature": temperature,
        "history": history,
        "reports": final_reports,
        "elapsed_seconds": round(time.time() - started, 1),
        "produce_classes": produce_classes,
        "quality_classes": quality_classes,
        "reproduce": " ".join([sys.executable, *sys.argv]),
    }
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"[+] Summary: {summary_path}")
    print(f"[+] Total time: {time.time() - started:.1f}s")
    print(
        "[!] These are validation/test crop metrics, not real-phone accuracy. "
        "Run models/evaluate_real_photos.py on labelled phone photos before "
        "quoting field numbers."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
