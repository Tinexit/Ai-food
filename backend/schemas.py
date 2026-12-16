"""Typed API contract.

The shapes below are additive to the original frontend contract. Existing root
aliases (food_name, is_fresh, gradcam_heatmap_base64, ...) are still emitted so
older clients do not break. New clients should use `items[]`, `verdict_summary`
and `message`.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

AgeGroup = Literal["Child", "Adult", "Elderly"]
LanguageCode = Literal["en", "hi"]
QualityClass = Literal["Fresh", "Rotten", "Uncertain"]
PlateVerdict = Literal["Safe", "Caution", "Unsafe"]
RiskLevel = Literal["warning", "caution", "safe"]


class NutritionData(BaseModel):
    calories_kcal: float = 0.0
    protein_g: float = 0.0
    carbohydrates_g: float = 0.0
    fat_g: float = 0.0
    fiber_g: float = 0.0
    sugar_g: float = 0.0
    sodium_mg: float = 0.0
    saturated_fat_g: float = 0.0

    available: bool = True
    source: str = "IFCT 2017 / ICMR-NIN (curated subset)"
    per: str = "100g"
    allergens: str = "None"
    regional_origin: str = ""
    local_produce_tip: str = ""
    local_produce_tip_hi: str = ""
    fssai_note: str = ""
    fssai_note_hi: str = ""


class HealthRisk(BaseModel):
    level: RiskLevel
    title: str
    description: str
    title_hi: str
    description_hi: str
    nutrient: str | None = None
    value: float | None = None
    threshold: float | None = None


class ImageQuality(BaseModel):
    blur_score: float
    brightness: float
    saturation: float
    acceptable: bool
    warning: str | None = None


class InspectedItem(BaseModel):
    item_id: int
    label: str
    label_localized: str
    label_hi: str = ""
    label_confidence: float = 0.0
    label_source: Literal["segmentation", "classifier", "fallback"] = "segmentation"

    quality_class: QualityClass
    is_fresh: bool
    is_uncertain: bool = False
    confidence: float = Field(ge=0.0, le=1.0)
    quality_score: float = Field(ge=0.0, le=100.0)
    quality_grade: Literal["A", "B", "C", "?"] = "?"

    health_score: float = Field(ge=0.0, le=100.0)
    health_status: str
    health_status_hi: str = ""
    bbox: list[float] = Field(min_length=4, max_length=4)
    mask_polygon: list[list[float]] = Field(default_factory=list)

    nutrition: NutritionData
    health_risks: list[HealthRisk] = Field(default_factory=list)
    gradcam_base64: str = ""
    explanation: str = ""
    explanation_hi: str = ""


class PredictResponse(BaseModel):
    status: Literal["ok", "uncertain"] = "ok"

    plate_verdict: PlateVerdict
    verdict_summary: str
    verdict_summary_hi: str
    message: str
    message_hi: str

    total_items_detected: int
    fresh_items_count: int
    rotten_items_count: int
    uncertain_items_count: int = 0
    items: list[InspectedItem]
    target_age_group: AgeGroup
    language: LanguageCode

    image_width: int
    image_height: int
    image_quality: ImageQuality
    segmentation_fallback: bool = False
    stage1_classes: list[str] = Field(default_factory=list)
    explanation_method: Literal["gradcam", "occlusion", "none"] = "none"

    model_version: str = "2.0.0"
    processing_ms: float = 0.0
    disclaimer: str
    disclaimer_hi: str

    # ------------------------------------------------------------------
    # Backward-compatible single-item aliases for older frontends.
    # ------------------------------------------------------------------
    food_name: str
    food_name_localized: str
    is_fresh: bool
    quality_label: str
    quality_score: float
    confidence: float
    health_score: float
    health_status: str
    freshness_explanation: str
    nutrition: NutritionData
    health_risks: list[HealthRisk]
    gradcam_heatmap_base64: str


class ErrorResponse(BaseModel):
    code: str
    message: str
    message_hi: str
    retryable: bool = True
    details: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    app_version: str
    stage1_loaded: bool
    stage2_loaded: bool
    stage2_mode: str
    gradcam_available: bool
    explanation_method: str = "none"
    onnx_providers: list[str]
    onnx_threads: int


# ---------------------------------------------------------------------------
# Request validation helpers
# ---------------------------------------------------------------------------


class PredictQuery(BaseModel):
    lang: LanguageCode = "en"
    target_age_group: AgeGroup = "Adult"

    @field_validator("target_age_group", mode="before")
    @classmethod
    def normalize_age(cls, value: Any) -> Any:
        if isinstance(value, str):
            cleaned = value.strip().capitalize()
            if cleaned in {"Child", "Adult", "Elderly"}:
                return cleaned
        return value
