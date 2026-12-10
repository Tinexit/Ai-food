"""Explainability.

Preferred path: real Grad-CAM using the PyTorch checkpoint (forward + backward
hooks). CPU-only deployments that do not install torch automatically fall back
to an ONNX occlusion sensitivity map. The API reports which method was used, so
the UI never calls an occlusion map "Grad-CAM".
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import numpy as np
from PIL import Image

from image_utils import encode_data_url

if TYPE_CHECKING:  # pragma: no cover
    from inference import Stage2Classifier

LOGGER = logging.getLogger(__name__)


def _jet(values: np.ndarray) -> np.ndarray:
    v = np.clip(values, 0.0, 1.0)
    r = np.clip(1.5 - np.abs(4.0 * v - 3.0), 0.0, 1.0)
    g = np.clip(1.5 - np.abs(4.0 * v - 2.0), 0.0, 1.0)
    b = np.clip(1.5 - np.abs(4.0 * v - 1.0), 0.0, 1.0)
    return (np.stack([r, g, b], axis=-1) * 255).astype(np.uint8)


def overlay_heatmap(
    crop: Image.Image, heatmap: np.ndarray, alpha: float = 0.48
) -> Image.Image:
    base = crop.convert("RGB")
    if max(base.size) > 448:
        scale = 448 / float(max(base.size))
        base = base.resize(
            (max(1, int(base.width * scale)), max(1, int(base.height * scale))),
            Image.Resampling.LANCZOS,
        )
    heat = Image.fromarray((np.clip(heatmap, 0, 1) * 255).astype(np.uint8)).resize(
        base.size, Image.Resampling.BILINEAR
    )
    colour = Image.fromarray(_jet(np.asarray(heat, dtype=np.float32) / 255.0))
    return Image.blend(base, colour, alpha=alpha)


class _Explainer(Protocol):
    method: str
    available: bool

    def explain(self, crop: Image.Image, target_class: int) -> str: ...


class TorchGradCAM:
    method = "gradcam"

    def __init__(self, checkpoint_path: Path) -> None:
        self.available = False
        self.model = None
        self.target_layer = None
        self.num_classes = 2
        self._torch = None
        self._build(checkpoint_path)

    def _build(self, checkpoint_path: Path) -> None:
        if not checkpoint_path.exists():
            return
        try:
            import torch
            import torch.nn as nn
            from torchvision import models
        except Exception as exc:  # noqa: BLE001 - optional dependency
            LOGGER.info("Torch explainer unavailable: %s", exc)
            return

        try:
            checkpoint = torch.load(
                checkpoint_path, map_location="cpu", weights_only=False
            )
            state = checkpoint.get("state_dict", checkpoint)
            classes = checkpoint.get("classes", ["Fresh", "Rotten"])
            self.num_classes = len(classes)
            model = models.efficientnet_v2_s(weights=None)
            in_features = model.classifier[1].in_features
            if any(key.startswith("classifier.1.1.") for key in state):
                model.classifier[1] = nn.Sequential(
                    nn.Dropout(p=0.3), nn.Linear(in_features, self.num_classes)
                )
            else:
                model.classifier[1] = nn.Linear(in_features, self.num_classes)
            model.load_state_dict(state, strict=True)
            model.eval()
            for parameter in model.parameters():
                parameter.requires_grad_(False)

            self.model = model
            self.target_layer = model.features[7]
            self._torch = torch
            self._activations = None
            self._gradients = None
            self.target_layer.register_forward_hook(self._save_activation)
            self.target_layer.register_full_backward_hook(self._save_gradient)
            self.available = True
            LOGGER.info("Real Grad-CAM enabled from %s", checkpoint_path)
        except Exception as exc:  # noqa: BLE001
            LOGGER.warning("Could not initialise Grad-CAM: %s", exc)

    def _save_activation(self, _module, _inputs, output) -> None:
        self._activations = output.detach()

    def _save_gradient(self, _module, _grad_input, grad_output) -> None:
        self._gradients = grad_output[0].detach()

    def _preprocess(self, crop: Image.Image):
        torch = self._torch
        image = crop.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR)
        array = np.asarray(image, dtype=np.float32) / 255.0
        mean = np.asarray([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.asarray([0.229, 0.224, 0.225], dtype=np.float32)
        array = (array - mean) / std
        return torch.from_numpy(array.transpose(2, 0, 1)).unsqueeze(0)

    def _heatmap(self, crop: Image.Image, target_class: int) -> np.ndarray | None:
        if not self.available:
            return None
        torch = self._torch
        try:
            self.model.zero_grad(set_to_none=True)
            tensor = self._preprocess(crop).requires_grad_(True)
            logits = self.model(tensor)
            class_index = min(max(target_class, 0), logits.shape[1] - 1)
            score = logits[0, class_index]
            score.backward()
            if self._activations is None or self._gradients is None:
                return None
            weights = self._gradients.mean(dim=(2, 3), keepdim=True)
            cam = (weights * self._activations).sum(dim=1, keepdim=True).relu()
            cam = torch.nn.functional.interpolate(
                cam, size=(224, 224), mode="bilinear", align_corners=False
            )
            array = cam.squeeze().detach().cpu().numpy()
            low, high = float(array.min()), float(array.max())
            if high - low < 1e-8:
                return np.zeros((224, 224), dtype=np.float32)
            return ((array - low) / (high - low)).astype(np.float32)
        except Exception as exc:  # noqa: BLE001
            LOGGER.warning("Grad-CAM failed: %s", exc)
            return None

    def explain(self, crop: Image.Image, target_class: int) -> str:
        heatmap = self._heatmap(crop, target_class)
        if heatmap is None:
            return ""
        return encode_data_url(overlay_heatmap(crop, heatmap), max_side=448, quality=76)


class OcclusionExplainer:
    """Coarse ONNX-only saliency: hide 4x4 patches and measure score drop."""

    method = "occlusion"
    available = True

    def __init__(self, classifier: "Stage2Classifier") -> None:
        self.classifier = classifier

    def explain(self, crop: Image.Image, target_class: int) -> str:
        try:
            work = crop.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR)
            base = np.asarray(work, dtype=np.uint8).copy()
            unit = 224 // 4
            variants: list[Image.Image] = []
            for row in range(4):
                for col in range(4):
                    variant = base.copy()
                    variant[
                        row * unit : (row + 1) * unit,
                        col * unit : (col + 1) * unit,
                    ] = 114
                    variants.append(Image.fromarray(variant))
            probs = self.classifier.predict_probs_for_images(variants)
            class_index = min(max(target_class, 0), probs.shape[1] - 1)
            baseline = self.classifier.predict_probs_for_images([work])[0, class_index]
            drops = (baseline - probs[:, class_index]).reshape(4, 4)
            drops = np.clip(drops, 0.0, None)
            if float(drops.max()) < 1e-8:
                heat = np.zeros((4, 4), dtype=np.float32)
            else:
                heat = drops / drops.max()
            heat_image = Image.fromarray((heat * 255).astype(np.uint8)).resize(
                (224, 224), Image.Resampling.BILINEAR
            )
            return encode_data_url(
                overlay_heatmap(work, np.asarray(heat_image, dtype=np.float32) / 255.0),
                max_side=448,
                quality=76,
            )
        except Exception as exc:  # noqa: BLE001
            LOGGER.warning("Occlusion explanation failed: %s", exc)
            return ""


class Explainer:
    def __init__(
        self, checkpoint_path: Path, classifier: "Stage2Classifier"
    ) -> None:
        self.torch = TorchGradCAM(checkpoint_path)
        self.occlusion = OcclusionExplainer(classifier)
        if self.torch.available:
            self.method = "gradcam"
        else:
            self.method = "occlusion"

    @property
    def available(self) -> bool:
        return self.torch.available or self.occlusion.available

    def explain(self, crop: Image.Image, target_class: int) -> str:
        if self.torch.available:
            return self.torch.explain(crop, target_class)
        return self.occlusion.explain(crop, target_class)


class NoopExplainer:
    method = "none"
    available = False

    def explain(self, crop: Image.Image, target_class: int) -> str:  # noqa: ARG002
        return ""
