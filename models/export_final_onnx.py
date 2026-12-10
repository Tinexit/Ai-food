"""
Export the final Stage 2 model to ONNX and write deployment metadata.

Supports both checkpoints:
  - new multi-task: {"format": "stage2_multitask_v1", quality_classes, produce_classes, ...}
  - legacy binary:  {"model_name": "efficientnet_v2_s", "classes": [...], "state_dict": ...}

What it does:
  1. Rebuilds the exact architecture from the checkpoint.
  2. Exports ONNX with a dynamic batch axis.
  3. Verifies PyTorch vs ONNX Runtime logits and batch sizes 1/4.
  4. Writes a metadata JSON with real hashes, classes, temperature and whatever
     validation metrics the checkpoint/report actually contains (never invented).

Usage:
    python models/export_final_onnx.py `
        --checkpoint models/weights/stage2_14produce_best.pt `
        --output models/weights/stage2_14produce.onnx `
        --metadata models/weights/stage2_14produce_metadata.json

    # Legacy binary checkpoint (does not overwrite the active artifact by default)
    python models/export_final_onnx.py `
        --checkpoint models/weights/stage2_freshness_best.pt `
        --output models/weights/stage2_freshness_rebuilt.onnx
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageOps

try:
    import onnx
    import onnxruntime as ort
    import torch
    import torch.nn as nn
    from torchvision import models
except ImportError as exc:  # pragma: no cover - environment guard
    print(
        "ONNX export needs torch, torchvision, onnx and onnxruntime.\n"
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
    )
except ImportError:  # running from the repository root
    from models.stage2_model import (  # type: ignore
        IMAGENET_MEAN,
        IMAGENET_STD,
        INPUT_SIZE,
        build_stage2_model,
    )

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CHECKPOINT = BASE_DIR / "models" / "weights" / "stage2_14produce_best.pt"
DEFAULT_OUTPUT = BASE_DIR / "models" / "weights" / "stage2_14produce.onnx"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export Stage 2 to ONNX.")
    parser.add_argument("--checkpoint", type=Path, default=DEFAULT_CHECKPOINT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--metadata",
        type=Path,
        default=None,
        help="Metadata output path (default: <output stem>_metadata.json).",
    )
    parser.add_argument("--opset", type=int, default=14)
    parser.add_argument(
        "--temperature",
        type=float,
        default=None,
        help="Override checkpoint temperature.",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=None,
        help="Validation/test report JSON to copy metrics from (optional).",
    )
    parser.add_argument(
        "--verify-images",
        type=Path,
        default=None,
        help="Optional folder of images for a top-1 parity check.",
    )
    parser.add_argument("--overwrite", action="store_true")
    return parser.parse_args()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def strip_prefixes(state_dict: dict[str, Any]) -> dict[str, Any]:
    cleaned = {}
    for key, value in state_dict.items():
        for prefix in ("module.", "model."):
            if key.startswith(prefix):
                key = key[len(prefix) :]
        cleaned[key] = value
    return cleaned


def load_checkpoint(
    path: Path,
) -> tuple[nn.Module, dict[str, Any], list[str], list[str], str]:
    checkpoint = torch.load(path, map_location="cpu", weights_only=False)
    if not isinstance(checkpoint, dict):
        raise ValueError("Checkpoint is not a dictionary.")
    state_dict = checkpoint.get("state_dict") or checkpoint.get("model_state_dict")
    if not isinstance(state_dict, dict):
        raise ValueError("Checkpoint has no state_dict/model_state_dict.")

    quality_classes = (
        checkpoint.get("quality_classes")
        or checkpoint.get("classes")
        or checkpoint.get("class_names")
    )
    produce_classes = checkpoint.get("produce_classes") or []
    if not isinstance(quality_classes, list) or not quality_classes:
        # Infer from the final quality head bias/weight.
        bias = state_dict.get("quality_head.bias")
        if bias is not None:
            quality_classes = [f"class_{index}" for index in range(int(bias.numel()))]
        else:
            raise ValueError("Cannot determine quality classes from checkpoint.")
    if not isinstance(produce_classes, list):
        produce_classes = []

    is_multitask = bool(produce_classes) or checkpoint.get("format") == "stage2_multitask_v1"
    if is_multitask:
        model = build_stage2_model(
            num_produce=len(produce_classes),
            num_quality=len(quality_classes),
            pretrained=False,
        )
        model.load_state_dict(strip_prefixes(state_dict))
        format_name = "stage2_multitask_v1"
    else:
        architecture = str(checkpoint.get("model_name", "efficientnet_v2_s")).lower()
        if "efficientnet" not in architecture:
            raise ValueError(
                f"Legacy export only supports EfficientNetV2-S, got {architecture!r}."
            )
        model = models.efficientnet_v2_s(weights=None)
        cleaned = strip_prefixes(state_dict)
        in_features = model.classifier[1].in_features
        if any(key.startswith("classifier.1.1.") for key in cleaned):
            # Older checkpoints wrapped the final linear layer in Dropout+Linear.
            model.classifier[1] = nn.Sequential(
                nn.Dropout(p=0.3), nn.Linear(in_features, len(quality_classes))
            )
        else:
            model.classifier[1] = nn.Linear(in_features, len(quality_classes))
        model.load_state_dict(cleaned)
        format_name = "stage2_binary_legacy"
    model.eval()
    return model, checkpoint, quality_classes, produce_classes, format_name


def preprocess(path: Path, size: int) -> np.ndarray:
    with Image.open(path) as raw:
        image = ImageOps.exif_transpose(raw).convert("RGB")
    width, height = image.size
    scale = 256.0 / max(min(width, height), 1)
    image = image.resize(
        (max(size, round(width * scale)), max(size, round(height * scale))),
        Image.Resampling.BICUBIC,
    )
    left = max((image.width - size) // 2, 0)
    top = max((image.height - size) // 2, 0)
    image = image.crop((left, top, left + size, top + size))
    array = np.asarray(image, dtype=np.float32) / 255.0
    array = (array - np.asarray(IMAGENET_MEAN, dtype=np.float32)) / np.asarray(
        IMAGENET_STD, dtype=np.float32
    )
    return np.transpose(array, (2, 0, 1))


def main() -> int:
    args = parse_args()
    checkpoint_path = args.checkpoint.resolve()
    output_path = args.output.resolve()
    metadata_path = (
        args.metadata.resolve()
        if args.metadata
        else output_path.with_name(f"{output_path.stem}_metadata.json")
    )
    if not checkpoint_path.exists():
        print(f"[!] Checkpoint not found: {checkpoint_path}", file=sys.stderr)
        return 2
    for path in (output_path, metadata_path):
        if path.exists() and not args.overwrite:
            print(
                f"[!] {path} already exists. Pass --overwrite to replace it.",
                file=sys.stderr,
            )
            return 2

    try:
        model, checkpoint, quality_classes, produce_classes, format_name = load_checkpoint(
            checkpoint_path
        )
    except (ValueError, RuntimeError) as exc:
        print(f"[!] Could not load checkpoint: {exc}", file=sys.stderr)
        return 2

    is_multitask = format_name == "stage2_multitask_v1"
    output_names = (
        ["quality_logits", "produce_logits"] if is_multitask else ["logits"]
    )
    dynamic_axes = {name: {0: "batch"} for name in output_names}
    dynamic_axes["images"] = {0: "batch"}

    dummy = torch.randn(2, 3, INPUT_SIZE, INPUT_SIZE)
    with torch.no_grad():
        torch_outputs = model(dummy)
    if not isinstance(torch_outputs, tuple):
        torch_outputs = (torch_outputs,)
    torch_outputs = tuple(tensor.cpu() for tensor in torch_outputs)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    metadata_path.parent.mkdir(parents=True, exist_ok=True)
    print(f"[+] Exporting {format_name} to {output_path} ...")
    torch.onnx.export(
        model,
        dummy,
        str(output_path),
        input_names=["images"],
        output_names=output_names,
        dynamic_axes=dynamic_axes,
        opset_version=args.opset,
        do_constant_folding=True,
    )

    onnx_model = onnx.load(str(output_path))
    onnx.checker.check_model(onnx_model)
    session = ort.InferenceSession(
        str(output_path), providers=["CPUExecutionProvider"]
    )
    input_name = session.get_inputs()[0].name
    runtime_outputs = session.run(None, {input_name: dummy.numpy()})
    parity: dict[str, Any] = {}
    for name, torch_tensor, runtime_tensor in zip(
        output_names, torch_outputs, runtime_outputs
    ):
        runtime_array = np.asarray(runtime_tensor)
        difference = float(
            np.max(np.abs(torch_tensor.numpy() - runtime_array))
        )
        torch_top1 = torch_tensor.argmax(dim=1).numpy()
        runtime_top1 = runtime_array.argmax(axis=1)
        agreement = float((torch_top1 == runtime_top1).mean())
        parity[name] = {
            "max_abs_diff": round(difference, 6),
            "top1_agreement": round(agreement, 4),
        }
        if difference > 1e-4 or agreement < 1.0:
            print(
                f"[!] Parity check failed for {name}: diff={difference}, "
                f"agreement={agreement}",
                file=sys.stderr,
            )
            return 3

    batch_checks = {}
    for batch_size in (1, 4):
        sample = np.random.randn(batch_size, 3, INPUT_SIZE, INPUT_SIZE).astype(np.float32)
        outputs = session.run(None, {input_name: sample})
        batch_checks[str(batch_size)] = [list(np.asarray(item).shape) for item in outputs]

    image_checks = None
    if args.verify_images and args.verify_images.exists():
        image_paths = sorted(
            path
            for path in args.verify_images.iterdir()
            if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
        )[:48]
        if image_paths:
            arrays = np.stack([preprocess(path, INPUT_SIZE) for path in image_paths])
            with torch.no_grad():
                reference = model(torch.from_numpy(arrays))
            if not isinstance(reference, tuple):
                reference = (reference,)
            runtime = session.run(None, {input_name: arrays})
            image_checks = {
                "num_images": len(image_paths),
                "top1_agreement": {
                    name: round(
                        float(
                            (
                                reference[index].argmax(dim=1).numpy()
                                == np.asarray(runtime[index]).argmax(axis=1)
                            ).mean()
                        ),
                        4,
                    )
                    for index, name in enumerate(output_names)
                },
            }

    temperature = args.temperature
    if temperature is None:
        temperature = checkpoint.get("temperature")
    if temperature is None:
        temperature = 1.0
        print(
            "[!] No temperature in the checkpoint and none passed; metadata "
            "will record T=1.0 (uncalibrated)."
        )
    if not (0.01 <= float(temperature) <= 20.0):
        print(f"[!] Invalid temperature {temperature}", file=sys.stderr)
        return 2

    report_data = None
    # Only metrics from an explicitly passed report are copied. Never attach
    # another model's validation report just because a file with a default name
    # happens to exist.
    report_path = args.report
    if report_path is not None and report_path.exists():
        try:
            report_data = json.loads(report_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            print(f"[!] Could not read report {report_path}: {exc}")
            report_data = None

    metrics = checkpoint.get("metrics")
    if metrics is None and report_data is not None:
        metrics = {
            "quality": report_data.get("quality"),
            "produce": report_data.get("produce"),
            "split": report_data.get("split"),
            "tta": report_data.get("tta"),
            "source": str(report_path),
        }

    metadata = {
        "schema_version": 2,
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "architecture": "efficientnet_v2_s",
        "format": format_name,
        "task": "multitask_freshness_produce" if is_multitask else "binary_freshness",
        "input_shape": [1, 3, INPUT_SIZE, INPUT_SIZE],
        "input_size": INPUT_SIZE,
        "mean": IMAGENET_MEAN,
        "std": IMAGENET_STD,
        "preprocessing": "resize shorter side to 256 (bicubic), center crop 224",
        "quality_classes": quality_classes,
        "produce_classes": produce_classes,
        # Backward-compatible alias used by backend/inference.py.
        "classes": quality_classes,
        "temperature": float(temperature),
        "opset_version": args.opset,
        "onnx": output_path.name,
        "onnx_sha256": sha256_file(output_path),
        "onnx_bytes": output_path.stat().st_size,
        "checkpoint": checkpoint_path.name,
        "checkpoint_sha256": sha256_file(checkpoint_path),
        "checkpoint_format": format_name,
        "best_epoch": checkpoint.get("best_epoch"),
        "trained_at": checkpoint.get("trained_at"),
        "manifest_sha256": checkpoint.get("manifest_sha256"),
        "metrics": metrics,
        "metrics_note": (
            "Metrics are copied from the training/test report or checkpoint on "
            "disk. Absent values stay null; nothing is estimated here."
        ),
        "parity": parity,
        "dynamic_batch_checks": batch_checks,
        "image_parity": image_checks,
        "limitations": [
            "Crop validation metrics are not real-phone accuracy.",
            "The produce head covers only the classes listed above.",
            "To use this artifact, set STAGE2_ONNX to this file and METADATA_PATH "
            "to this metadata file, restart the API, and confirm /health reports "
            "stage2_mode=multitask. The legacy stage2_freshness.onnx remains the "
            "default until you do.",
        ],
    }
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    print(f"[+] ONNX: {output_path}")
    print(f"[+] Metadata: {metadata_path}")
    print(
        f"[+] Parity: "
        + ", ".join(
            f"{name} diff={item['max_abs_diff']} top1={item['top1_agreement']}"
            for name, item in parity.items()
        )
    )
    print(f"[+] Temperature: {temperature}")
    print(
        "[!] Set MODELS_DIR to this folder and make sure the backend loader "
        "supports this format before replacing the active artifact."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
