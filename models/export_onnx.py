"""
ONNX Model Exporter for AI Food Quality Inspector
Exports trained ConvNeXt / EfficientNet models to ONNX with dynamic batch sizing.
Includes starter model generator for instantaneous zero-setup backend execution.
"""

import json
import argparse
from pathlib import Path
import torch
import torch.nn as nn
from torchvision import models

def export_to_onnx(
    checkpoint_path: Path,
    output_path: Path,
    arch: str = "convnext_base",
    num_classes: int = 28,
    opset_version: int = 14
):
    """Exports a trained PyTorch checkpoint to ONNX format."""
    device = torch.device("cpu")
    print(f"[+] Loading weights from {checkpoint_path} for ONNX export...")
    
    from train import build_model
    model = build_model(arch, num_classes=num_classes, pretrained=False)
    
    if checkpoint_path.exists():
        checkpoint = torch.load(checkpoint_path, map_location=device)
        state_dict = checkpoint.get("model_state_dict", checkpoint)
        model.load_state_dict(state_dict)
        class_names = checkpoint.get("class_names")
    else:
        print("[!] Checkpoint not found; exporting initialized base model.")
        class_names = None

    model.eval()
    dummy_input = torch.randn(1, 3, 224, 224, requires_grad=False)
    
    output_path.parent.mkdir(parents=True, exist_ok=True)
    print(f"[+] Exporting to ONNX: {output_path} (opset {opset_version})...")
    
    torch.onnx.export(
        model,
        dummy_input,
        str(output_path),
        export_params=True,
        opset_version=opset_version,
        do_constant_folding=True,
        input_names=["input"],
        output_names=["output"],
        dynamic_axes={
            "input": {0: "batch_size"},
            "output": {0: "batch_size"}
        }
    )
    print(f"[SUCCESS] ONNX model exported to: {output_path}")

    # Export companion metadata
    metadata_path = output_path.parent / "model_metadata.json"
    mapping_file = Path(__file__).parent.parent / "datasets" / "class_mapping.json"
    
    if mapping_file.exists():
        with open(mapping_file, "r", encoding="utf-8") as f:
            mapping_data = json.load(f)
            class_list = [info["class_name"] for _, info in sorted(mapping_data.items(), key=lambda x: x[1]["class_id"])]
    else:
        class_list = class_names or [f"class_{i}" for i in range(num_classes)]

    meta = {
        "architecture": arch,
        "input_shape": [1, 3, 224, 224],
        "mean": [0.485, 0.456, 0.406],
        "std": [0.229, 0.224, 0.225],
        "classes": class_list,
        "opset_version": opset_version
    }
    with open(metadata_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    print(f"[+] Metadata written to: {metadata_path}")

def create_starter_model(output_path: Path):
    """Creates a ready-to-run EfficientNet ONNX model for instant inference out-of-the-box."""
    print("[+] Creating instant starter model for immediate inference testing...")
    mapping_file = Path(__file__).parent.parent / "datasets" / "class_mapping.json"
    if mapping_file.exists():
        with open(mapping_file, "r", encoding="utf-8") as f:
            mapping_data = json.load(f)
            num_classes = len(mapping_data)
    else:
        num_classes = 28

    model = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.DEFAULT)
    in_features = model.classifier[1].in_features
    model.classifier[1] = nn.Sequential(
        nn.Dropout(p=0.2),
        nn.Linear(in_features, num_classes)
    )
    model.eval()

    output_path.parent.mkdir(parents=True, exist_ok=True)
    dummy_input = torch.randn(1, 3, 224, 224, requires_grad=False)
    torch.onnx.export(
        model,
        dummy_input,
        str(output_path),
        export_params=True,
        opset_version=14,
        do_constant_folding=True,
        input_names=["input"],
        output_names=["output"],
        dynamic_axes={"input": {0: "batch_size"}, "output": {0: "batch_size"}}
    )
    print(f"[SUCCESS] Starter ONNX model generated at: {output_path}")

    # Generate metadata
    metadata_path = output_path.parent / "model_metadata.json"
    if mapping_file.exists():
        with open(mapping_file, "r", encoding="utf-8") as f:
            mapping_data = json.load(f)
            class_list = [info["class_name"] for _, info in sorted(mapping_data.items(), key=lambda x: x[1]["class_id"])]
    else:
        class_list = [f"class_{i}" for i in range(num_classes)]

    meta = {
        "architecture": "efficientnet_b0",
        "input_shape": [1, 3, 224, 224],
        "mean": [0.485, 0.456, 0.406],
        "std": [0.229, 0.224, 0.225],
        "classes": class_list,
        "opset_version": 14
    }
    with open(metadata_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    print(f"[+] Metadata written to: {metadata_path}")

def main():
    parser = argparse.ArgumentParser(description="Export model to ONNX")
    parser.add_argument("--checkpoint", type=Path, default=Path(__file__).parent / "weights" / "best_model.pt")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "weights" / "food_quality_model.onnx")
    parser.add_argument("--arch", default="convnext_base")
    parser.add_argument("--starter", action="store_true", help="Generate lightweight starter model immediately")
    args = parser.parse_args()

    if args.starter or not args.checkpoint.exists():
        create_starter_model(args.output)
    else:
        export_to_onnx(args.checkpoint, args.output, arch=args.arch)

if __name__ == "__main__":
    main()
