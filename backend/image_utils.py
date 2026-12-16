"""Image validation, EXIF correction, quality gates and mask helpers."""

from __future__ import annotations

import base64
import io
from dataclasses import dataclass
from typing import Iterable

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from schemas import ImageQuality


class ImageDecodeError(ValueError):
    """Raised when bytes cannot be decoded as a supported image."""


@dataclass(frozen=True)
class LetterboxResult:
    image: Image.Image
    ratio: float
    pad_x: float
    pad_y: float


def load_image(raw: bytes, max_side: int = 1600) -> Image.Image:
    """Decode, auto-rotate using EXIF, convert to RGB and cap the long side."""
    try:
        with Image.open(io.BytesIO(raw)) as opened:
            if opened.width * opened.height > 16_000_000 or getattr(opened, 'n_frames', 1) != 1:
                raise ImageDecodeError('Choose a single photo below 16 megapixels.')
            opened.load()
            image = ImageOps.exif_transpose(opened).convert("RGB")
    except (Image.DecompressionBombError, UnidentifiedImageError, OSError, ValueError) as exc:
        raise ImageDecodeError("The uploaded file is not a readable image.") from exc

    if max(image.size) > max_side:
        scale = max_side / float(max(image.size))
        image = image.resize(
            (max(1, int(image.width * scale)), max(1, int(image.height * scale))),
            Image.Resampling.LANCZOS,
        )
    return image


def assess_quality(
    image: Image.Image,
    blur_reject: float = 15.0,
    blur_warn: float = 60.0,
    dark_reject: float = 25.0,
    bright_reject: float = 245.0,
) -> ImageQuality:
    """Blur/brightness/saturation checks.

    Variance of Laplacian is intentionally used only as a *soft* signal: smooth
    produce (peeled banana, mango) can score low without being out of focus.
    We therefore reject only very low scores and warn below a higher value.
    """
    small = image.copy()
    small.thumbnail((512, 512), Image.Resampling.BILINEAR)
    gray = np.asarray(small.convert("L"), dtype=np.float32)

    if gray.shape[0] >= 3 and gray.shape[1] >= 3:
        lap = (
            -4.0 * gray[1:-1, 1:-1]
            + gray[:-2, 1:-1]
            + gray[2:, 1:-1]
            + gray[1:-1, :-2]
            + gray[1:-1, 2:]
        )
        blur_score = float(lap.var())
    else:
        blur_score = 0.0

    brightness = float(gray.mean())
    saturation = float(
        np.asarray(small.convert("HSV"), dtype=np.float32)[:, :, 1].mean() / 255.0
    )

    warning: str | None = None
    acceptable = True
    if brightness < dark_reject:
        acceptable = False
        warning = "too_dark"
    elif brightness > bright_reject:
        acceptable = False
        warning = "too_bright"
    elif blur_score < blur_reject:
        acceptable = False
        warning = "too_blurry"
    elif blur_score < blur_warn:
        warning = "soft_focus"

    return ImageQuality(
        blur_score=round(blur_score, 2),
        brightness=round(brightness, 2),
        saturation=round(saturation, 4),
        acceptable=acceptable,
        warning=warning,
    )


def letterbox(
    image: Image.Image, size: int = 320, color: tuple[int, int, int] = (114, 114, 114)
) -> LetterboxResult:
    """Resize while preserving aspect ratio and pad to a square."""
    width, height = image.size
    ratio = min(size / width, size / height)
    new_w, new_h = max(1, round(width * ratio)), max(1, round(height * ratio))
    resized = image.resize((new_w, new_h), Image.Resampling.BILINEAR)
    canvas = Image.new("RGB", (size, size), color)
    pad_x = (size - new_w) / 2.0
    pad_y = (size - new_h) / 2.0
    canvas.paste(resized, (int(round(pad_x)), int(round(pad_y))))
    return LetterboxResult(canvas, ratio, pad_x, pad_y)


def map_box_from_letterbox(
    box: Iterable[float],
    ratio: float,
    pad_x: float,
    pad_y: float,
    original_width: int,
    original_height: int,
) -> list[float]:
    x1, y1, x2, y2 = box
    x1 = (x1 - pad_x) / ratio
    y1 = (y1 - pad_y) / ratio
    x2 = (x2 - pad_x) / ratio
    y2 = (y2 - pad_y) / ratio
    x1 = max(0.0, min(float(original_width - 1), x1))
    y1 = max(0.0, min(float(original_height - 1), y1))
    x2 = max(x1 + 1.0, min(float(original_width), x2))
    y2 = max(y1 + 1.0, min(float(original_height), y2))
    return [round(x1, 2), round(y1, 2), round(x2, 2), round(y2, 2)]


def expand_box(
    box: list[float], width: int, height: int, padding: float = 0.08
) -> list[float]:
    x1, y1, x2, y2 = box
    bw, bh = x2 - x1, y2 - y1
    return [
        max(0.0, x1 - bw * padding),
        max(0.0, y1 - bh * padding),
        min(float(width), x2 + bw * padding),
        min(float(height), y2 + bh * padding),
    ]


def safe_crop(image: Image.Image, box: list[float]) -> Image.Image:
    x1, y1, x2, y2 = (int(round(v)) for v in box)
    x1 = max(0, min(image.width - 1, x1))
    y1 = max(0, min(image.height - 1, y1))
    x2 = max(x1 + 2, min(image.width, x2))
    y2 = max(y1 + 2, min(image.height, y2))
    return image.crop((x1, y1, x2, y2))


def _convex_hull(points: np.ndarray) -> np.ndarray:
    """Andrew's monotone chain. `points` is (N, 2) as x, y."""
    if len(points) <= 2:
        return points
        # Deduplicate and sort.
    unique = sorted({(float(x), float(y)) for x, y in points})
    lower: list[tuple[float, float]] = []
    for point in unique:
        while len(lower) >= 2 and _cross(lower[-2], lower[-1], point) <= 0:
            lower.pop()
        lower.append(point)
    upper: list[tuple[float, float]] = []
    for point in reversed(unique):
        while len(upper) >= 2 and _cross(upper[-2], upper[-1], point) <= 0:
            upper.pop()
        upper.append(point)
    return np.asarray(lower[:-1] + upper[:-1], dtype=np.float32)


def _cross(
    origin: tuple[float, float], a: tuple[float, float], b: tuple[float, float]
) -> float:
    return (a[0] - origin[0]) * (b[1] - origin[1]) - (a[1] - origin[1]) * (
        b[0] - origin[0]
    )


def mask_to_polygon(
    mask: np.ndarray, max_points: int = 28
) -> list[list[float]]:
    """Approximate an instance mask with a small convex-hull polygon.

    YOLO returns dense masks. A compact polygon keeps JSON small and is enough
    for the UI highlight. The bbox remains the authoritative localisation.
    """
    if mask.ndim != 2 or not np.any(mask > 0.5):
        return []
    ys, xs = np.nonzero(mask > 0.5)
    if len(xs) < 8:
        return []
    points = np.column_stack([xs, ys]).astype(np.float32)
    hull = _convex_hull(points)
    if len(hull) < 3:
        return []
    if len(hull) > max_points:
        indices = np.linspace(0, len(hull) - 1, max_points).round().astype(int)
        hull = hull[indices]
    return [[round(float(x), 1), round(float(y), 1)] for x, y in hull]


def encode_data_url(
    image: Image.Image, max_side: int = 512, quality: int = 78
) -> str:
    """Encode a PIL image as a compact JPEG data URL."""
    out = image.convert("RGB")
    if max(out.size) > max_side:
        scale = max_side / float(max(out.size))
        out = out.resize(
            (max(1, int(out.width * scale)), max(1, int(out.height * scale))),
            Image.Resampling.LANCZOS,
        )
    buffer = io.BytesIO()
    out.save(buffer, format="JPEG", quality=quality, optimize=True)
    payload = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{payload}"


def save_jpeg(image: Image.Image, path: str, max_side: int = 1200) -> None:
    out = image.convert("RGB")
    if max(out.size) > max_side:
        scale = max_side / float(max(out.size))
        out = out.resize(
            (max(1, int(out.width * scale)), max(1, int(out.height * scale))),
            Image.Resampling.LANCZOS,
        )
    out.save(path, format="JPEG", quality=85, optimize=True)
