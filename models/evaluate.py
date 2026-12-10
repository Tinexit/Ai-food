"""
Model Evaluation and Metric Verification.
Calculates Accuracy, Precision, Recall, F1 Score, and Confusion Matrix.
CRITICAL: Only reports actual metrics computed on the test split.
"""

import sys
import json
import argparse
from pathlib import Path

import torch
from torch.utils.data import DataLoader
from dataset import FoodQualityDataset, get_val_transforms
from model import build_food_model

def run_evaluation(checkpoint_path: Path, manifest_path: Path, data_dir: Path, batch_size: int = 32):
    test_csv = manifest_path / "test.csv"
    classes_json = manifest_path / "classes.json"

    if not checkpoint_path.exists():
        print(f"[ERROR] Checkpoint not found at: {checkpoint_path}")
        print("Please train a model first using `python models/train.py`.")
        return None

    if not test_csv.exists() or not classes_json.exists():
        print(f"[ERROR] Test manifest not found at: {test_csv}")
        print("Please ensure datasets are preprocessed via `python datasets/preprocess.py`.")
        return None

    with open(classes_json, "r") as f:
        meta = json.load(f)
        classes = meta["classes"]
        class_to_idx = {c: i for i, c in enumerate(classes)}

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Loading checkpoint: {checkpoint_path}")
    checkpoint = torch.load(checkpoint_path, map_location=device)

    arch = checkpoint.get("arch", "efficientnet_v2_s")
    model, _ = build_food_model(arch=arch, num_classes=len(classes), pretrained=False)
    model.load_state_dict(checkpoint["model_state_dict"])
    model = model.to(device)
    model.eval()

    test_dataset = FoodQualityDataset(test_csv, data_dir, transform=get_val_transforms(), class_to_idx=class_to_idx)
    if len(test_dataset) == 0:
        print("[ERROR] Test dataset is empty. Cannot compute evaluation metrics.")
        return None

    test_loader = DataLoader(test_dataset, batch_size=batch_size, shuffle=False, num_workers=2)

    all_preds = []
    all_targets = []

    print(f"Evaluating {len(test_dataset)} test samples on {device}...")
    with torch.no_grad():
        for images, targets, _ in test_loader:
            images = images.to(device)
            outputs = model(images)
            _, preds = torch.max(outputs, 1)

            all_preds.extend(preds.cpu().numpy().tolist())
            all_targets.extend(targets.numpy().tolist())

    # Compute metrics using sklearn
    try:
        from sklearn.metrics import classification_report, accuracy_score, precision_score, recall_score, f1_score, confusion_matrix
    except ImportError:
        print("[NOTICE] scikit-learn is required to calculate comprehensive metrics.")
        print("Install via: pip install scikit-learn")
        correct = sum([p == t for p, t in zip(all_preds, all_targets)])
        acc = correct / len(all_targets)
        print(f"Overall Accuracy: {acc*100:.2f}% ({correct}/{len(all_targets)})")
        return {"accuracy": acc}

    acc = accuracy_score(all_targets, all_preds)
    macro_precision = precision_score(all_targets, all_preds, average="macro", zero_division=0)
    macro_recall = recall_score(all_targets, all_preds, average="macro", zero_division=0)
    macro_f1 = f1_score(all_targets, all_preds, average="macro", zero_division=0)

    print("=" * 60)
    print("EVALUATION RESULTS (Verified on Test Split)")
    print("=" * 60)
    print(f"Total Test Samples Evaluated: {len(all_targets)}")
    print(f"Top-1 Accuracy:               {acc * 100:.2f}%")
    print(f"Macro Precision:              {macro_precision * 100:.2f}%")
    print(f"Macro Recall:                 {macro_recall * 100:.2f}%")
    print(f"Macro F1-Score:               {macro_f1 * 100:.2f}%")
    print("=" * 60)

    target_names = [classes[i] for i in sorted(list(set(all_targets)))]
    report = classification_report(all_targets, all_preds, target_names=target_names, zero_division=0)
    print("\nDetailed Per-Class Breakdown:\n")
    print(report)

    return {
        "accuracy": acc,
        "precision": macro_precision,
        "recall": macro_recall,
        "f1": macro_f1
    }

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Evaluate model on test dataset")
    parser.add_argument("--checkpoint", type=str, default="models/checkpoints/best_model.pth", help="Path to checkpoint")
    parser.add_argument("--manifest-dir", type=str, default="datasets/processed/manifests", help="Path to manifests")
    parser.add_argument("--data-dir", type=str, default="datasets/processed", help="Path to dataset images")
    parser.add_argument("--batch-size", type=int, default=32, help="Batch size")
    args = parser.parse_args()

    run_evaluation(Path(args.checkpoint), Path(args.manifest_dir), Path(args.data_dir), args.batch_size)
