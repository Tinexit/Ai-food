 """
Grad-CAM (Gradient-weighted Class Activation Mapping) implementation.
Produces visual explanations for produce quality decisions and generates
base64-encoded image overlays for frontend display.
"""

import io
import base64
from typing import Optional, Tuple
import numpy as np
from PIL import Image

import torch
import torch.nn as nn
import torch.nn.functional as F

class GradCAM:
    def __init__(self, model: nn.Module, target_layer: nn.Module):
        self.model = model
        self.target_layer = target_layer
        self.activations: Optional[torch.Tensor] = None
        self.gradients: Optional[torch.Tensor] = None

        # Register forward and backward hooks
        self.fwd_hook = self.target_layer.register_forward_hook(self._save_activations)
        self.bwd_hook = self.target_layer.register_full_backward_hook(self._save_gradients)

    def _save_activations(self, module, input, output):
        self.activations = output.detach()

    def _save_gradients(self, module, grad_input, grad_output):
        self.gradients = grad_output[0].detach()

    def generate_heatmap(self, input_tensor: torch.Tensor, target_class: Optional[int] = None) -> np.ndarray:
        """
        Runs forward + backward pass to generate a 2D normalized heatmap [0, 1].
        """
        try:
            with torch.enable_grad():
                self.model.eval()
                self.model.zero_grad()

                # Clone tensor with gradients enabled
                inp = input_tensor.clone().detach().requires_grad_(True)
                logits = self.model(inp)
                if target_class is None:
                    target_class = torch.argmax(logits, dim=1).item()

                score = logits[:, target_class].sum()
                score.backward(retain_graph=False)

                if self.gradients is None or self.activations is None:
                    return np.ones((224, 224), dtype=np.float32) * 0.5

                weights = torch.mean(self.gradients, dim=[2, 3], keepdim=True)
                cam = torch.sum(weights * self.activations, dim=1, keepdim=True)
                cam = F.relu(cam)
                cam = F.interpolate(cam, size=(inp.shape[2], inp.shape[3]), mode='bilinear', align_corners=False)
                cam = cam.squeeze().cpu().numpy()

                cam_min, cam_max = cam.min(), cam.max()
                if cam_max - cam_min > 1e-8:
                    cam = (cam - cam_min) / (cam_max - cam_min)
                else:
                    cam = np.zeros_like(cam)

                return cam
        except Exception as e:
            print(f"[!] Warning in GradCAM.generate_heatmap: {e}")
            return np.ones((224, 224), dtype=np.float32) * 0.5

    def remove_hooks(self):
        """Clean up hooks to prevent memory leaks."""
        try:
            self.fwd_hook.remove()
            self.bwd_hook.remove()
        except Exception:
            pass

def colormap_jet(values: np.ndarray) -> np.ndarray:
    """
    Pure NumPy implementation of a Jet-like colormap (no OpenCV dependency needed).
    Maps float values in [0, 1] to RGB uint8 array of shape (H, W, 3).
    """
    v = np.clip(values, 0.0, 1.0)
    r = np.clip(1.5 - np.abs(4.0 * v - 3.0), 0.0, 1.0)
    g = np.clip(1.5 - np.abs(4.0 * v - 2.0), 0.0, 1.0)
    b = np.clip(1.5 - np.abs(4.0 * v - 1.0), 0.0, 1.0)
    rgb = np.stack([r, g, b], axis=-1)
    return (rgb * 255).astype(np.uint8)

def overlay_heatmap_on_image(
    original_image: Image.Image,
    heatmap: np.ndarray,
    alpha: float = 0.5
) -> Image.Image:
    """
    Blends a 2D heatmap [0, 1] onto the original PIL image.
    Downscales large images to max dimension 800px for responsiveness.
    """
    try:
        orig = original_image.convert("RGB")
        orig_w, orig_h = orig.size
        
        max_dim = 800
        if max(orig_w, orig_h) > max_dim:
            scale = max_dim / float(max(orig_w, orig_h))
            orig_w = max(1, int(orig_w * scale))
            orig_h = max(1, int(orig_h * scale))
            orig = orig.resize((orig_w, orig_h), Image.Resampling.BILINEAR)

        heatmap_img = Image.fromarray((np.clip(heatmap, 0, 1) * 255).astype(np.uint8)).resize(
            (orig_w, orig_h), resample=Image.Resampling.BILINEAR
        )
        heatmap_norm = np.array(heatmap_img).astype(np.float32) / 255.0
        
        color_map_arr = colormap_jet(heatmap_norm)
        color_map_img = Image.fromarray(color_map_arr).convert("RGBA")
        
        orig_rgba = orig.convert("RGBA")
        blended = Image.blend(orig_rgba, color_map_img, alpha=alpha)
        return blended.convert("RGB")
    except Exception as e:
        print(f"[!] Warning in overlay_heatmap_on_image: {e}")
        return original_image.convert("RGB")

def image_to_base64(image: Image.Image, format: str = "JPEG") -> str:
    """Encode PIL image as base64 data URL."""
    try:
        buffered = io.BytesIO()
        image.save(buffered, format=format, quality=85)
        img_str = base64.b64encode(buffered.getvalue()).decode("utf-8")
        mime = "image/jpeg" if format.upper() == "JPEG" else "image/png"
        return f"data:{mime};base64,{img_str}"
    except Exception:
        return "data:image/jpeg;base64,"
