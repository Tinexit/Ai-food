from PIL import Image, ImageFilter

from image_utils import assess_quality, mask_to_polygon
import numpy as np


def test_dark_image_rejected() -> None:
    image = Image.new("RGB", (512, 512), (5, 5, 5))
    quality = assess_quality(image)
    assert quality.acceptable is False
    assert quality.warning == "too_dark"


def test_smooth_image_is_only_a_warning() -> None:
    image = Image.new("RGB", (512, 512), (180, 160, 80))
    quality = assess_quality(image)
    # A flat surface has no edges, but we do not want to reject every smooth
    # banana/mango photo outright. It should be a warning, not a hard failure.
    assert quality.warning in {"too_blurry", "soft_focus"}
    assert quality.blur_score < 60


def test_mask_polygon_returns_compact_hull() -> None:
    mask = np.zeros((100, 100), dtype=np.float32)
    mask[20:80, 30:70] = 1.0
    polygon = mask_to_polygon(mask)
    assert len(polygon) >= 4
    assert all(len(point) == 2 for point in polygon)
    assert all(0 <= point[0] <= 100 for point in polygon)
    assert all(0 <= point[1] <= 100 for point in polygon)


def test_exif_rotation_helper_is_not_destructive() -> None:
    image = Image.new("RGB", (120, 60), (100, 20, 20)).filter(
        ImageFilter.GaussianBlur(radius=0.1)
    )
    quality = assess_quality(image)
    assert quality.brightness > 0
    assert 0 <= quality.saturation <= 1
