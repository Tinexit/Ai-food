"""
Model Architecture Definitions for ConvNeXt-Base and EfficientNetV2-S.
Includes hooks and layer references for Grad-CAM explainability.
"""

from typing import Tuple
import torch
import torch.nn as nn
from torchvision import models

def build_food_model(
    arch: str = "efficientnet_v2_s",
    num_classes: int = 28,
    pretrained: bool = True
) -> Tuple[nn.Module, str]:
    """
    Constructs vision model with specified backbone and replaced classification head.
    Returns (model, target_layer_name_for_gradcam).
    """
    arch = arch.lower()

    if arch in ["efficientnet_v2_s", "efficientnet"]:
        weights = models.EfficientNet_V2_S_Weights.DEFAULT if pretrained else None
        model = models.efficientnet_v2_s(weights=weights)
        in_features = model.classifier[1].in_features
        model.classifier[1] = nn.Sequential(
            nn.Dropout(p=0.3, inplace=True),
            nn.Linear(in_features, num_classes)
        )
        target_layer = "features.7"  # Last convolutional feature block

    elif arch in ["convnext_base", "convnext"]:
        weights = models.ConvNeXt_Base_Weights.DEFAULT if pretrained else None
        model = models.convnext_base(weights=weights)
        in_features = model.classifier[2].in_features
        model.classifier[2] = nn.Sequential(
            nn.Dropout(p=0.3),
            nn.Linear(in_features, num_classes)
        )
        target_layer = "features.7"  # Last conv block in ConvNeXt

    elif arch in ["mobilenet_v3_small", "mobilenet"]:
        weights = models.MobileNet_V3_Small_Weights.DEFAULT if pretrained else None
        model = models.mobilenet_v3_small(weights=weights)
        in_features = model.classifier[3].in_features
        model.classifier[3] = nn.Linear(in_features, num_classes)
        target_layer = "features.12"

    else:
        raise ValueError(f"Unsupported architecture: {arch}. Choose efficientnet_v2_s or convnext_base.")

    return model, target_layer
