"""
Shared EfficientNetV2-S multi-task architecture for Stage 2.

Two heads share one backbone:
  - quality_logits: fresh / rotten
  - produce_logits: produce type (apple, banana, ...)

Keeping the definition in one place means training and ONNX export cannot drift
apart. Import this module from `models/` (the scripts do).
"""

from __future__ import annotations

import torch
import torch.nn as nn
from torchvision import models


IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]
INPUT_SIZE = 224


class MultiTaskEfficientNetV2S(nn.Module):
    def __init__(
        self,
        num_produce: int,
        num_quality: int = 2,
        dropout: float = 0.3,
        pretrained: bool = True,
    ) -> None:
        super().__init__()
        if num_produce < 1 or num_quality < 2:
            raise ValueError("num_produce must be >= 1 and num_quality >= 2")

        weights = models.EfficientNet_V2_S_Weights.DEFAULT if pretrained else None
        backbone = models.efficientnet_v2_s(weights=weights)
        in_features = backbone.classifier[1].in_features

        self.features = backbone.features
        self.avgpool = backbone.avgpool
        self.dropout = nn.Dropout(p=dropout)
        self.quality_head = nn.Linear(in_features, num_quality)
        self.produce_head = nn.Linear(in_features, num_produce)

    def forward(self, images: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        features = self.features(images)
        pooled = self.avgpool(features)
        flat = torch.flatten(pooled, 1)
        flat = self.dropout(flat)
        return self.quality_head(flat), self.produce_head(flat)


def build_stage2_model(
    num_produce: int,
    num_quality: int = 2,
    dropout: float = 0.3,
    pretrained: bool = False,
) -> MultiTaskEfficientNetV2S:
    return MultiTaskEfficientNetV2S(
        num_produce=num_produce,
        num_quality=num_quality,
        dropout=dropout,
        pretrained=pretrained,
    )


def unfreeze_last_blocks(model: MultiTaskEfficientNetV2S, blocks: int) -> None:
    """Freeze everything, then unfreeze the last N feature blocks + both heads."""
    for parameter in model.parameters():
        parameter.requires_grad = False
    feature_blocks = list(model.features.children())
    if blocks < 0:
        blocks = len(feature_blocks)
    for block in feature_blocks[-blocks:] if blocks else []:
        for parameter in block.parameters():
            parameter.requires_grad = True
    for parameter in model.quality_head.parameters():
        parameter.requires_grad = True
    for parameter in model.produce_head.parameters():
        parameter.requires_grad = True


def count_parameters(model: nn.Module) -> tuple[int, int]:
    total = sum(parameter.numel() for parameter in model.parameters())
    trainable = sum(
        parameter.numel() for parameter in model.parameters() if parameter.requires_grad
    )
    return total, trainable
