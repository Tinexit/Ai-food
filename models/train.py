"""
Training Script for AI Food Quality & Freshness Vision Model.
Supports ConvNeXt-Base and EfficientNetV2-S.
Uses AdamW, Cosine Annealing, and Mixed Precision (AMP).
"""

import os
import sys
import json
import time
import argparse
from pathlib import Path

import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torch.optim import AdamW
from torch.optim.lr_scheduler import CosineAnnealingLR

from dataset import FoodQualityDataset, get_train_transforms, get_val_transforms
from model import build_food_model

def train_epoch(model, loader, criterion, optimizer, scaler, device):
    model.train()
    total_loss, correct, total = 0.0, 0, 0

    for images, targets, _ in loader:
        images, targets = images.to(device), targets.to(device)
        optimizer.zero_grad()

        # Mixed precision
        with torch.amp.autocast(device_type="cuda" if "cuda" in device.type else "cpu", enabled=device.type == "cuda"):
            outputs = model(images)
            loss = criterion(outputs, targets)

        if scaler and device.type == "cuda":
            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()
        else:
            loss.backward()
            optimizer.step()

        total_loss += loss.item() * images.size(0)
        _, preds = outputs.max(1)
        correct += preds.eq(targets).sum().item()
        total += targets.size(0)

    return total_loss / total, correct / total

def evaluate(model, loader, criterion, device):
    model.eval()
    total_loss, correct, total = 0.0, 0, 0

    with torch.no_grad():
        for images, targets, _ in loader:
            images, targets = images.to(device), targets.to(device)
            outputs = model(images)
            loss = criterion(outputs, targets)

            total_loss += loss.item() * images.size(0)
            _, preds = outputs.max(1)
            correct += preds.eq(targets).sum().item()
            total += targets.size(0)

    return total_loss / total, correct / total

def main():
    parser = argparse.ArgumentParser(description="Train Food Quality Classification Model")
    parser.add_argument("--arch", type=str, default="efficientnet_v2_s", choices=["efficientnet_v2_s", "convnext_base"], help="Model backbone")
    parser.add_argument("--epochs", type=int, default=25, help="Number of epochs")
    parser.add_argument("--batch-size", type=int, default=32, help="Batch size")
    parser.add_argument("--lr", type=float, default=1e-4, help="Learning rate")
    parser.add_argument("--manifest-dir", type=str, default="datasets/processed/manifests", help="Path to manifest folder")
    parser.add_argument("--data-dir", type=str, default="datasets/processed", help="Root data directory")
    parser.add_argument("--save-dir", type=str, default="models/checkpoints", help="Save directory")
    args = parser.parse_args()

    manifest_path = Path(args.manifest_dir)
    save_path = Path(args.save_dir)
    save_path.mkdir(parents=True, exist_ok=True)

    # Check for manifests
    train_csv = manifest_path / "train.csv"
    val_csv = manifest_path / "val.csv"
    classes_json = manifest_path / "classes.json"

    if not train_csv.exists() or not val_csv.exists():
        print(f"[ERROR] Manifests not found in {manifest_path}!")
        print("Please run `python datasets/preprocess.py` after downloading datasets.")
        sys.exit(1)

    with open(classes_json, "r") as f:
        meta = json.load(f)
        classes = meta["classes"]
        num_classes = len(classes)
        class_to_idx = {c: i for i, c in enumerate(classes)}

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Training on device: {device} | Architecture: {args.arch} | Classes: {num_classes}")

    # Datasets and Loaders
    train_dataset = FoodQualityDataset(train_csv, Path(args.data_dir), transform=get_train_transforms(), class_to_idx=class_to_idx)
    val_dataset = FoodQualityDataset(val_csv, Path(args.data_dir), transform=get_val_transforms(), class_to_idx=class_to_idx)

    train_loader = DataLoader(train_dataset, batch_size=args.batch_size, shuffle=True, num_workers=2, pin_memory=True)
    val_loader = DataLoader(val_dataset, batch_size=args.batch_size, shuffle=False, num_workers=2, pin_memory=True)

    # Model, Loss, Optimizer, Scheduler
    model, _ = build_food_model(arch=args.arch, num_classes=num_classes, pretrained=True)
    model = model.to(device)

    criterion = nn.CrossEntropyLoss(label_smoothing=0.1)
    optimizer = AdamW(model.parameters(), lr=args.lr, weight_decay=1e-2)
    scheduler = CosineAnnealingLR(optimizer, T_max=args.epochs, eta_min=1e-6)
    scaler = torch.amp.GradScaler("cuda") if device.type == "cuda" else None

    best_val_acc = 0.0

    print("\nStarting Training Loop...")
    for epoch in range(1, args.epochs + 1):
        t0 = time.time()
        train_loss, train_acc = train_epoch(model, train_loader, criterion, optimizer, scaler, device)
        val_loss, val_acc = evaluate(model, val_loader, criterion, device)
        scheduler.step()
        elapsed = time.time() - t0

        print(f"Epoch [{epoch:02d}/{args.epochs:02d}] ({elapsed:.1f}s) | "
              f"Train Loss: {train_loss:.4f} Acc: {train_acc*100:.2f}% | "
              f"Val Loss: {val_loss:.4f} Acc: {val_acc*100:.2f}% | "
              f"LR: {scheduler.get_last_lr()[0]:.2e}")

        # Save checkpoint
        checkpoint = {
            "epoch": epoch,
            "arch": args.arch,
            "num_classes": num_classes,
            "classes": classes,
            "model_state_dict": model.state_dict(),
            "val_acc": val_acc,
            "val_loss": val_loss
        }

        torch.save(checkpoint, save_path / "last_model.pth")
        if val_acc > best_val_acc:
            best_val_acc = val_acc
            torch.save(checkpoint, save_path / "best_model.pth")
            print(f"  --> Saved new best checkpoint with Val Acc: {best_val_acc*100:.2f}%")

    print(f"\nTraining completed! Best Validation Accuracy: {best_val_acc*100:.2f}%")
    print(f"Best checkpoint saved to: {save_path / 'best_model.pth'}")

if __name__ == "__main__":
    main()
