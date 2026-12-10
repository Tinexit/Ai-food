"""Runtime configuration for the FoodSense / NutriLens backend.

Everything is environment-driven so the same image can run locally, in Docker,
or behind a reverse proxy without code changes.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default


def _resolve_artifact(models_dir: Path, env_name: str, default: str) -> Path:
    value = os.getenv(env_name, "").strip() or default
    path = Path(value)
    return path if path.is_absolute() else models_dir / path


@dataclass(frozen=True)
class Settings:
    app_name: str = "FoodSense AI API"
    app_version: str = "2.0.0"

    # Model artifacts -----------------------------------------------------
    models_dir: Path = field(
        default_factory=lambda: Path(
            os.getenv("MODELS_DIR", str(BASE_DIR / "models" / "weights"))
        )
    )
    stage1_onnx: Path = field(init=False)
    stage2_onnx: Path = field(init=False)
    stage2_torch: Path = field(init=False)
    metadata_path: Path = field(init=False)

    # Runtime -------------------------------------------------------------
    onnx_threads: int = field(default_factory=lambda: _env_int("ONNX_THREADS", 4))
    enable_tta: bool = field(default_factory=lambda: _env_bool("ENABLE_TTA", False))
    # auto      -> real Grad-CAM when torch + checkpoint exist, otherwise no map
    # occlusion -> ONNX occlusion sensitivity (accurate-ish, costs ~1 s per item)
    # none      -> fastest, no heatmap
    explain_mode: str = field(
        default_factory=lambda: os.getenv("EXPLAIN_MODE", "auto").strip().lower()
    )
    max_explained_items: int = field(
        default_factory=lambda: _env_int("MAX_EXPLAINED_ITEMS", 1)
    )
    max_detections: int = field(default_factory=lambda: _env_int("MAX_DETECTIONS", 8))
    stage1_conf: float = field(
        default_factory=lambda: _env_float("STAGE1_CONF", 0.25)
    )
    stage1_iou: float = field(default_factory=lambda: _env_float("STAGE1_IOU", 0.45))
    uncertain_threshold: float = field(
        default_factory=lambda: _env_float("UNCERTAIN_THRESHOLD", 0.60)
    )
    no_food_threshold: float = field(
        default_factory=lambda: _env_float("NO_FOOD_THRESHOLD", 0.60)
    )

    # Image gates ---------------------------------------------------------
    max_upload_bytes: int = field(
        default_factory=lambda: _env_int("MAX_UPLOAD_BYTES", 10 * 1024 * 1024)
    )
    max_image_side: int = field(
        default_factory=lambda: _env_int("MAX_IMAGE_SIDE", 1600)
    )
    # Smooth produce (a peeled banana scores ~13 on the bundled samples) must
    # not be rejected as "blurry". Only very low variance is a hard failure.
    blur_reject_threshold: float = field(
        default_factory=lambda: _env_float("BLUR_REJECT_THRESHOLD", 6.0)
    )
    blur_warn_threshold: float = field(
        default_factory=lambda: _env_float("BLUR_WARN_THRESHOLD", 25.0)
    )
    dark_reject_threshold: float = field(
        default_factory=lambda: _env_float("DARK_REJECT_THRESHOLD", 25.0)
    )
    bright_reject_threshold: float = field(
        default_factory=lambda: _env_float("BRIGHT_REJECT_THRESHOLD", 245.0)
    )

    # Persistence ---------------------------------------------------------
    db_path: Path = field(
        default_factory=lambda: Path(
            os.getenv("DB_PATH", str(BACKEND_DIR / "data" / "foodsense.db"))
        )
    )
    static_dir: Path = field(
        default_factory=lambda: Path(
            os.getenv("STATIC_DIR", str(BACKEND_DIR / "static"))
        )
    )
    public_base_url: str = field(
        default_factory=lambda: os.getenv("PUBLIC_BASE_URL", "http://127.0.0.1:8000")
    )

    # Auth ----------------------------------------------------------------
    jwt_secret: str = field(
        default_factory=lambda: os.getenv(
            "JWT_SECRET", "dev-only-change-me-foodsense-2026"
        )
    )
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = field(
        default_factory=lambda: _env_int("JWT_EXPIRE_MINUTES", 60 * 24 * 7)
    )

    # HTTP ----------------------------------------------------------------
    cors_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            origin.strip()
            for origin in os.getenv(
                "CORS_ORIGINS",
                "http://localhost:3000,http://127.0.0.1:3000",
            ).split(",")
            if origin.strip()
        )
    )
    log_level: str = field(
        default_factory=lambda: os.getenv("LOG_LEVEL", "INFO").upper()
    )

    def __post_init__(self) -> None:
        object.__setattr__(
            self,
            "stage1_onnx",
            _resolve_artifact(self.models_dir, "STAGE1_ONNX", "stage1_seg.onnx"),
        )
        object.__setattr__(
            self,
            "stage2_onnx",
            _resolve_artifact(
                self.models_dir, "STAGE2_ONNX", "stage2_freshness.onnx"
            ),
        )
        object.__setattr__(
            self,
            "stage2_torch",
            _resolve_artifact(
                self.models_dir, "STAGE2_TORCH", "stage2_freshness_best.pt"
            ),
        )
        object.__setattr__(
            self,
            "metadata_path",
            _resolve_artifact(
                self.models_dir, "METADATA_PATH", "model_metadata.json"
            ),
        )


settings = Settings()
