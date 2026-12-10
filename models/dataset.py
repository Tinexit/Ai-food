"""
PyTorch Dataset and Augmentation Pipeline for Food Quality & Freshness.
Uses ImageNet normalization, RandAugment, ColorJitter, and RandomResizedCrop.
"""

from pathlib import Path
from typing import Tuple, Optional
import pandas as pd
from PIL import Image

import torch
from torch.utils.data import Dataset
from torchvision import transforms

# ImageNet standard statistics
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]

def get_train_transforms(image_size: int = 224) -> transforms.Compose:
    """Rigorous training augmentation pipeline."""
    return transforms.Compose([
        transforms.RandomResizedCrop(image_size, scale=(0.75, 1.0)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.2),
        transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2, hue=0.05),
        transforms.RandAugment(num_ops=2, magnitude=9),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD)
    ])

def get_val_transforms(image_size: int = 224) -> transforms.Compose:
    """Deterministic validation & testing transformation pipeline."""
    return transforms.Compose([
        transforms.Resize(int(image_size * 1.14)),  # e.g., 256 for 224
        transforms.CenterCrop(image_size),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD)
    ])

class FoodQualityDataset(Dataset):
    """
    Dataset loader reading from train/val/test CSV manifests.
    """
    def __init__(self, manifest_csv: Path, base_dir: Path, transform=None, class_to_idx: Optional[dict] = None):
        self.base_dir = Path(base_dir)
        self.df = pd.read_csv(manifest_csv)
        self.transform = transform
        
        # Build or use class index
        unique_labels = sorted(self.df["label"].unique())
        if class_to_idx is None:
            self.class_to_idx = {lbl: idx for idx, lbl in enumerate(unique_labels)}
        else:
            self.class_to_idx = class_to_idx
            
        self.idx_to_class = {idx: lbl for lbl, idx in self.class_to_idx.items()}

    def __len__(self) -> int:
        return len(self.df)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int, str]:
        row = self.df.iloc[idx]
        img_rel_path = row["image_path"]
        img_full_path = self.base_dir / img_rel_path

        # Load image safely
        try:
            image = Image.open(img_full_path).convert("RGB")
        except Exception as e:
            # Fallback black image in case of corrupted file
            image = Image.new("RGB", (224, 224), color=(0, 0, 0))

        if self.transform:
            image = self.transform(image)

        label_str = row["label"]
        label_idx = self.class_to_idx.get(label_str, 0)

        return image, label_idx, label_str
