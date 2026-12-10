"""
Stage 1: YOLO11s-seg training at 640 px on merged Indian-food/thali data.

Why this script exists:
  - The active Stage 1 artifact is YOLOv8n-seg at 320 px and mislabels small
    produce. This script trains a larger, higher-resolution segmentation model
    on every labelled source you provide.
  - YOLO datasets often overlap and have different class maps. The merge step
    remaps label indices into one class list, copies images/labels into a clean
    tree, and writes a single data.yaml.
  - Rare classes are oversampled (duplicated train images) before training, so
    rice/dal/roti are not drowned out by vegetable/egg.

Requires `ultralytics` plus torch. It will not run without them and will not
invent metrics.

Usage:
    python models/train_stage1_yolo11.py `
        --data datasets/rasoi-dataset/data.yaml `
        --data datasets/indian-food-image-dataset/data.yaml `
        --epochs 100 --imgsz 640 --batch 16

    # Prepare the merged dataset without training:
    python models/train_stage1_yolo11.py --dry-run

    # Activate only after checking the ONNX and metrics:
    python models/train_stage1_yolo11.py --activate
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import shutil
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

try:
    import yaml
except ImportError as exc:  # pragma: no cover
    print("PyYAML is required: python -m pip install pyyaml", file=sys.stderr)
    raise SystemExit(2)

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = BASE_DIR / "datasets" / "processed" / "stage1_yolo11_merged"
DEFAULT_PROJECT = BASE_DIR / "models" / "yolo11_runs"
WEIGHTS_DIR = BASE_DIR / "models" / "weights"
REPORTS_DIR = BASE_DIR / "models" / "reports"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
SPLITS = ("train", "val", "test")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Merge YOLO seg datasets and train YOLO11s-seg at 640."
    )
    parser.add_argument(
        "--data",
        action="append",
        default=None,
        help="Source data.yaml. Repeat for each dataset.",
    )
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--model", default="yolo11s-seg.pt")
    parser.add_argument("--epochs", type=int, default=100)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument(
        "--device", default="auto", help="auto, cpu, 0, 0,1, ..."
    )
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--patience", type=int, default=25)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--project", type=Path, default=DEFAULT_PROJECT)
    parser.add_argument("--name", default="stage1_yolo11")
    parser.add_argument(
        "--balance",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Oversample rare classes in the train split (default: on).",
    )
    parser.add_argument(
        "--balance-target",
        type=float,
        default=0.5,
        help="Repeat rare classes until they reach this fraction of the largest class.",
    )
    parser.add_argument("--max-repeat", type=int, default=4)
    parser.add_argument("--opset", type=int, default=12)
    parser.add_argument(
        "--overwrite-merged",
        action="store_true",
        help="Delete and rebuild the merged dataset directory if it exists.",
    )
    parser.add_argument(
        "--activate",
        action="store_true",
        help="After a successful export, back up and replace stage1_seg.onnx.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Prepare the merged dataset and exit without training.",
    )
    return parser.parse_args()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def class_names(raw: Any) -> list[str]:
    if isinstance(raw, dict):
        items = {int(key): str(value) for key, value in raw.items()}
        return [items[index] for index in sorted(items)]
    if isinstance(raw, list):
        return [str(item) for item in raw]
    raise ValueError(f"Unsupported names section: {raw!r}")


def resolve_source_root(yaml_path: Path, data: dict[str, Any]) -> Path:
    root = Path(str(data.get("path", ".")))
    if not root.is_absolute():
        root = (yaml_path.parent / root).resolve()
    return root


def image_dirs_for_split(root: Path, value: Any) -> list[Path]:
    values = value if isinstance(value, list) else [value]
    directories = []
    for item in values:
        path = Path(str(item))
        if not path.is_absolute():
            path = root / path
        directories.append(path.resolve())
    return directories


def labels_dir_for(images_dir: Path) -> Path:
    # Standard layout: <root>/images/<split> and <root>/labels/<split>.
    if images_dir.parent.name.lower() == "images":
        return images_dir.parent.parent / "labels" / images_dir.name
    # Flat layout: images and labels are siblings.
    return images_dir.parent / "labels"


def parse_seg_label(path: Path, class_map: dict[int, int]) -> tuple[list[str], int]:
    """Return remapped YOLO-seg lines and a count of invalid lines."""
    lines: list[str] = []
    invalid = 0
    for raw_line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        tokens = raw_line.strip().split()
        if not tokens:
            continue
        if len(tokens) < 7 or (len(tokens) - 1) % 2 != 0:
            invalid += 1
            continue
        try:
            source_class = int(float(tokens[0]))
            coordinates = [float(value) for value in tokens[1:]]
        except ValueError:
            invalid += 1
            continue
        if source_class not in class_map:
            invalid += 1
            continue
        if any(value < -0.01 or value > 1.01 for value in coordinates):
            invalid += 1
            continue
        lines.append(
            " ".join([str(class_map[source_class])] + [f"{value:.6f}" for value in coordinates])
        )
    return lines, invalid


def copy_pair(
    image_path: Path,
    label_lines: list[str],
    destination_images: Path,
    destination_labels: Path,
    destination_name: str,
) -> None:
    destination_image = destination_images / destination_name
    destination_label = destination_labels / f"{Path(destination_name).stem}.txt"
    destination_images.mkdir(parents=True, exist_ok=True)
    destination_labels.mkdir(parents=True, exist_ok=True)
    if not destination_image.exists():
        shutil.copy2(image_path, destination_image)
    if not destination_label.exists():
        destination_label.write_text("\n".join(label_lines) + "\n", encoding="utf-8")


def merge_datasets(
    data_yamls: list[Path],
    output_dir: Path,
    balance: bool,
    balance_target: float,
    max_repeat: int,
    seed: int,
    dry_run: bool,
    overwrite: bool,
) -> tuple[Path, dict[str, Any]]:
    names: list[str] = []
    name_to_index: dict[str, int] = {}
    per_source: dict[str, Any] = {}
    class_counts: dict[str, Counter[str]] = {split: Counter() for split in SPLITS}
    records: dict[str, list[tuple[Path, list[str], str]]] = {
        split: [] for split in SPLITS
    }
    warnings: list[str] = []

    for source_index, yaml_path in enumerate(data_yamls):
        if not yaml_path.exists():
            warnings.append(f"missing data.yaml: {yaml_path}")
            continue
        data = yaml.safe_load(yaml_path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or "names" not in data:
            warnings.append(f"invalid data.yaml (no names): {yaml_path}")
            continue
        source_names = class_names(data["names"])
        root = resolve_source_root(yaml_path, data)
        source_key = f"{source_index:02d}_{yaml_path.parent.name or yaml_path.stem}"
        source_summary = {
            "yaml": str(yaml_path),
            "root": str(root),
            "classes": source_names,
            "splits": {},
            "invalid_label_lines": 0,
            "missing_labels": 0,
        }
        class_map: dict[int, int] = {}
        for index, name in enumerate(source_names):
            normalized = name.strip()
            if normalized not in name_to_index:
                name_to_index[normalized] = len(names)
                names.append(normalized)
            class_map[index] = name_to_index[normalized]

        print(f"[+] Merging {yaml_path} ({len(source_names)} classes)")
        for split in SPLITS:
            if split not in data:
                continue
            split_count = 0
            for images_dir in image_dirs_for_split(root, data[split]):
                if not images_dir.exists():
                    warnings.append(f"missing {split} images: {images_dir}")
                    continue
                labels_dir = labels_dir_for(images_dir)
                for image_path in sorted(images_dir.rglob("*")):
                    if not image_path.is_file() or image_path.suffix.lower() not in IMAGE_EXTENSIONS:
                        continue
                    relative = image_path.relative_to(images_dir)
                    label_path = labels_dir / relative.with_suffix(".txt")
                    if not label_path.exists():
                        source_summary["missing_labels"] += 1
                        continue
                    label_lines, invalid = parse_seg_label(label_path, class_map)
                    source_summary["invalid_label_lines"] += invalid
                    if not label_lines:
                        continue
                    flattened = "_".join(relative.with_suffix("").parts)
                    destination_name = f"{source_key}__{flattened}{image_path.suffix.lower()}"
                    records[split].append((image_path, label_lines, destination_name))
                    split_count += 1
                    for line in label_lines:
                        class_counts[split][names[int(line.split()[0])]] += 1
            source_summary["splits"][split] = split_count
            print(f"    {split}: {split_count} labelled images")
        per_source[source_key] = source_summary

    if not records["train"]:
        raise ValueError("No training images with valid segmentation labels were found.")
    if not records["val"]:
        raise ValueError(
            "No validation images were found. Add a val split or create one "
            "from held-out thali photos; refusing to train without validation."
        )

    if dry_run:
        summary = {
            "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "dry_run": True,
            "names": names,
            "sources": per_source,
            "warnings": warnings,
            "planned_images": {split: len(items) for split, items in records.items()},
        }
        REPORTS_DIR.mkdir(parents=True, exist_ok=True)
        path = REPORTS_DIR / "stage1_yolo11_dry_run.json"
        path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
        return path, summary

    if output_dir.exists():
        if overwrite:
            print(f"[+] Removing existing merged dataset at {output_dir}")
            shutil.rmtree(output_dir)
        else:
            existing_images = list((output_dir / "images").rglob("*")) if (output_dir / "images").exists() else []
            if existing_images:
                raise ValueError(
                    f"{output_dir} already contains images. Pass "
                    "--overwrite-merged to rebuild it, or choose another --output-dir."
                )
    for split in SPLITS:
        (output_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (output_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    for split in ("train", "val", "test"):
        for image_path, label_lines, destination_name in records[split]:
            copy_pair(
                image_path,
                label_lines,
                output_dir / "images" / split,
                output_dir / "labels" / split,
                destination_name,
            )

    balanced_added = 0
    if balance and records["train"]:
        train_counts = class_counts["train"]
        largest = max(train_counts.values()) if train_counts else 0
        target_count = max(1, int(math.ceil(largest * balance_target)))
        records_by_class: dict[str, list[tuple[Path, list[str], str]]] = defaultdict(list)
        for item in records["train"]:
            classes = {names[int(line.split()[0])] for line in item[1]}
            for class_name in classes:
                records_by_class[class_name].append(item)
        rng = random.Random(seed)
        for class_name, count in sorted(train_counts.items()):
            if count >= target_count:
                continue
            factor = min(max_repeat, max(1, math.ceil(target_count / max(count, 1))))
            candidates = records_by_class[class_name]
            for repeat_index in range(1, factor):
                for image_path, label_lines, destination_name in candidates:
                    stem = Path(destination_name).stem
                    suffix = Path(destination_name).suffix
                    copy_pair(
                        image_path,
                        label_lines,
                        output_dir / "images" / "train",
                        output_dir / "labels" / "train",
                        f"{stem}__bal{repeat_index}{suffix}",
                    )
                    balanced_added += 1
                    for line in label_lines:
                        class_counts["train"][names[int(line.split()[0])]] += 1
            print(
                f"[+] Oversampled {class_name}: {count} -> "
                f"{class_counts['train'][class_name]} images"
            )

    data_yaml = {
        "path": str(output_dir.resolve()),
        "train": "images/train",
        "val": "images/val",
        "names": {index: name for index, name in enumerate(names)},
    }
    if records["test"]:
        data_yaml["test"] = "images/test"
    merged_yaml = output_dir / "data.yaml"
    merged_yaml.write_text(
        yaml.safe_dump(data_yaml, sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )

    summary = {
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "dry_run": False,
        "data_yaml": str(merged_yaml),
        "names": names,
        "num_classes": len(names),
        "sources": per_source,
        "images": {split: len(items) for split, items in records.items()},
        "balanced_extra_images": balanced_added,
        "class_instance_counts": {
            split: dict(sorted(counter.items())) for split, counter in class_counts.items()
        },
        "warnings": warnings,
    }
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    summary_path = REPORTS_DIR / "stage1_yolo11_merge_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return merged_yaml, summary


def safe_metric(metrics: Any, name: str) -> float | None:
    try:
        value = getattr(metrics, name)
        return float(value)
    except (AttributeError, TypeError, ValueError):
        return None


def train_and_export(
    args: argparse.Namespace, merged_yaml: Path, summary: dict[str, Any]
) -> int:
    try:
        from ultralytics import YOLO
    except ImportError as exc:  # pragma: no cover - environment guard
        print(
            "Stage 1 training needs Ultralytics + PyTorch:\n"
            "  python -m pip install -r models/requirements-train.txt\n"
            f"Original error: {exc}",
            file=sys.stderr,
        )
        return 2

    device: Any
    if args.device == "auto":
        import torch

        device = 0 if torch.cuda.is_available() else "cpu"
    elif args.device.isdigit():
        device = int(args.device)
    else:
        device = args.device

    print("=" * 78)
    print(" STAGE 1 — YOLO11s-seg")
    print(f" Data: {merged_yaml}")
    print(f" Classes ({len(summary['names'])}): {', '.join(summary['names'])}")
    print(
        f" Images: {summary['images']} | "
        f"balanced extra: {summary['balanced_extra_images']}"
    )
    print(
        f" Device: {device} | epochs: {args.epochs} | imgsz: {args.imgsz} | "
        f"batch: {args.batch}"
    )
    print("=" * 78)

    model = YOLO(args.model)
    train_results = model.train(
        data=str(merged_yaml),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=device,
        workers=args.workers,
        patience=args.patience,
        seed=args.seed,
        deterministic=True,
        optimizer="AdamW",
        lr0=0.001,
        lrf=0.01,
        cos_lr=True,
        warmup_epochs=3.0,
        close_mosaic=10,
        mosaic=1.0,
        mixup=0.15,
        copy_paste=0.3,
        degrees=10.0,
        translate=0.1,
        scale=0.5,
        fliplr=0.5,
        flipud=0.0,
        hsv_h=0.015,
        hsv_s=0.7,
        hsv_v=0.4,
        overlap_mask=True,
        mask_ratio=4,
        project=str(args.project),
        name=args.name,
        exist_ok=True,
        verbose=True,
        plots=True,
    )

    best_path = Path(str(getattr(model.trainer, "best", "")))
    if not best_path.exists():
        candidate = Path(model.trainer.save_dir) / "weights" / "best.pt"
        if candidate.exists():
            best_path = candidate
    if not best_path.exists():
        print("[!] Training finished but best.pt was not found.", file=sys.stderr)
        return 2
    WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
    checkpoint_path = WEIGHTS_DIR / "stage1_yolo11_best.pt"
    shutil.copy2(best_path, checkpoint_path)

    print("[+] Validating best checkpoint ...")
    validation = YOLO(str(checkpoint_path)).val(
        data=str(merged_yaml),
        split="val",
        imgsz=args.imgsz,
        batch=args.batch,
        device=device,
        workers=args.workers,
    )
    metrics = {
        "box_map50": safe_metric(validation.box, "map50"),
        "box_map50_95": safe_metric(validation.box, "map"),
        "mask_map50": safe_metric(validation.seg, "map50"),
        "mask_map50_95": safe_metric(validation.seg, "map"),
    }
    test_metrics = None
    if "test" in summary["images"] and summary["images"]["test"]:
        print("[+] Evaluating held-out test split ...")
        test_validation = YOLO(str(checkpoint_path)).val(
            data=str(merged_yaml),
            split="test",
            imgsz=args.imgsz,
            batch=args.batch,
            device=device,
            workers=args.workers,
        )
        test_metrics = {
            "box_map50": safe_metric(test_validation.box, "map50"),
            "box_map50_95": safe_metric(test_validation.box, "map"),
            "mask_map50": safe_metric(test_validation.seg, "map50"),
            "mask_map50_95": safe_metric(test_validation.seg, "map"),
        }

    print("[+] Exporting ONNX ...")
    exported = YOLO(str(checkpoint_path)).export(
        format="onnx",
        imgsz=args.imgsz,
        opset=args.opset,
        simplify=True,
        dynamic=False,
        nms=False,
    )
    exported_path = Path(str(exported))
    onnx_path = WEIGHTS_DIR / "stage1_yolo11_seg.onnx"
    shutil.copy2(exported_path, onnx_path)

    activated = False
    if args.activate:
        active = WEIGHTS_DIR / "stage1_seg.onnx"
        if active.exists():
            backup = WEIGHTS_DIR / "stage1_seg.onnx.bak"
            if not backup.exists():
                shutil.copy2(active, backup)
        shutil.copy2(onnx_path, active)
        activated = True
        print(f"[+] Activated {active} (backup: stage1_seg.onnx.bak)")

    metadata = {
        "schema_version": 2,
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "architecture": "yolo11s-seg",
        "task": "instance_segmentation",
        "input_size": args.imgsz,
        "classes": summary["names"],
        "num_classes": len(summary["names"]),
        "checkpoint": str(checkpoint_path),
        "checkpoint_sha256": sha256_file(checkpoint_path),
        "onnx": str(onnx_path),
        "onnx_sha256": sha256_file(onnx_path),
        "onnx_bytes": onnx_path.stat().st_size,
        "opset": args.opset,
        "metrics": metrics,
        "test_metrics": test_metrics,
        "dataset": {
            "data_yaml": str(merged_yaml),
            "images": summary["images"],
            "balanced_extra_images": summary["balanced_extra_images"],
            "class_instance_counts": summary["class_instance_counts"],
            "sources": summary["sources"],
        },
        "training_args": {
            "epochs": args.epochs,
            "batch": args.batch,
            "imgsz": args.imgsz,
            "seed": args.seed,
            "model": args.model,
        },
        "activated": activated,
        "limitations": [
            "Trained only on the labelled sources listed in dataset.sources.",
            "mAP on thali validation is not a guarantee for every Indian dish.",
            "The bundled backend loads stage1_seg.onnx; use --activate to replace "
            "it after checking this report.",
        ],
    }
    metadata_path = WEIGHTS_DIR / "stage1_yolo11_metadata.json"
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    report_lines = [
        "# Stage 1 YOLO11s-seg report",
        "",
        f"- Model: `{args.model}`",
        f"- Input: {args.imgsz}×{args.imgsz}",
        f"- Classes ({len(summary['names'])}): {', '.join(summary['names'])}",
        f"- Train images: {summary['images'].get('train', 0)}",
        f"- Val images: {summary['images'].get('val', 0)}",
        f"- Test images: {summary['images'].get('test', 0)}",
        f"- Rare-class extra images: {summary['balanced_extra_images']}",
        "",
        "## Validation metrics (genuine)",
        "",
        "| Metric | Value |",
        "| :--- | ---: |",
    ]
    for key, value in metrics.items():
        report_lines.append(
            f"| {key} | {'n/a' if value is None else f'{value:.4f}'} |"
        )
    if test_metrics:
        report_lines.extend(["", "## Test metrics", "", "| Metric | Value |", "| :--- | ---: |"])
        for key, value in test_metrics.items():
            report_lines.append(
                f"| {key} | {'n/a' if value is None else f'{value:.4f}'} |"
            )
    report_lines.extend(
        [
            "",
            "## Notes",
            "",
            "- Merge warnings: "
            + (", ".join(summary["warnings"]) if summary["warnings"] else "none"),
            "- Do not quote these numbers for classes absent from the sources.",
            "",
        ]
    )
    report_path = REPORTS_DIR / "stage1_yolo11_report.md"
    report_path.write_text("\n".join(report_lines), encoding="utf-8")

    print(f"[+] Checkpoint: {checkpoint_path}")
    print(f"[+] ONNX: {onnx_path}")
    print(f"[+] Metadata: {metadata_path}")
    print(f"[+] Report: {report_path}")
    print(
        "[!] Inspect the report and ONNX before using --activate. "
        "The current demo backend was validated with stage1_seg.onnx."
    )
    return 0


def main() -> int:
    args = parse_args()
    data_yamls = [Path(item) for item in (args.data or [])]
    if not data_yamls:
        candidates = [
            BASE_DIR / "datasets" / "rasoi-dataset" / "data.yaml",
            BASE_DIR / "datasets" / "indian-food-image-dataset" / "data.yaml",
        ]
        data_yamls = [candidate for candidate in candidates if candidate.exists()]
    data_yamls = [path.resolve() for path in data_yamls]
    if not data_yamls:
        print(
            "No source data.yaml found. Pass --data for each labelled YOLO "
            "segmentation dataset (with train and val splits).",
            file=sys.stderr,
        )
        return 2

    try:
        merged_yaml, summary = merge_datasets(
            data_yamls=data_yamls,
            output_dir=args.output_dir.resolve(),
            balance=args.balance,
            balance_target=args.balance_target,
            max_repeat=args.max_repeat,
            seed=args.seed,
            dry_run=args.dry_run,
            overwrite=args.overwrite_merged,
        )
    except (ValueError, yaml.YAMLError) as exc:
        print(f"[!] Dataset merge failed: {exc}", file=sys.stderr)
        return 2

    if args.dry_run:
        print(f"[+] Dry run summary: {merged_yaml}")
        print(json.dumps(summary, indent=2))
        return 0
    return train_and_export(args, merged_yaml, summary)


if __name__ == "__main__":
    raise SystemExit(main())
