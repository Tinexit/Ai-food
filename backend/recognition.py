"""Interchangeable detectors. External images require explicit selection per request."""
import os
from typing import Protocol

import httpx
from PIL import Image
from pydantic import BaseModel, Field, model_validator

from config import settings
from image_utils import encode_data_url
from inference import PipelineError


class RecognitionProvider(Protocol):
    def predict(self, image: Image.Image, mode: str) -> dict: ...


def unavailable(message):
    raise PipelineError("model_unavailable", message, "मॉडल उपलब्ध नहीं है।", status_code=503)


class LocalDetector:
    def __init__(self, model):
        self.model = model

    def predict(self, image, mode="meal"):
        if self.model is None:
            unavailable("Segmentation model unavailable. Try manual entry.")
        return {"model": settings.stage1_onnx.name, "items": [
            {"name": item.label, "confidence": item.confidence, "polygon": item.polygon,
             "alternatives": item.alternatives, "uncertain": item.confidence < settings.uncertain_threshold}
            for item in self.model.predict(image)[:settings.max_detections]
        ]}


class Suggestion(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    box: tuple[float, float, float, float]
    grams: float | None = Field(default=None, gt=0, le=5000)
    alternatives: list[str] = Field(default_factory=list, max_length=3)

    @model_validator(mode="after")
    def check_bounds(self):
        x, y, u, v = self.box
        if not (0 <= x < u <= 1 and 0 <= y < v <= 1):
            raise ValueError("Invalid box")
        return self


class Meal(BaseModel):
    items: list[Suggestion] = Field(max_length=12)


class Label(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    per100: dict[str, float] = Field(max_length=24)
    ingredients: str | None = Field(default=None, max_length=3000)
    allergens: str | None = Field(default=None, max_length=500)


class VisionProvider:
    @staticmethod
    def ready():
        return os.getenv("VISION_URL", "").startswith("https://") and all(os.getenv(k) for k in ("VISION_URL", "VISION_KEY", "VISION_MODEL"))

    def predict(self, image, mode):
        if not self.ready():
            unavailable("Optional vision provider is unconfigured.")
        prompt = ("Transcribe only explicitly printed per 100 gram numbers, never per serving or per ml. "
                  "Output JSON {name,per100,ingredients,allergens}. Allowed per100 keys: kcal, protein, "
                  "carbs, fat, fibre, sugar, added, saturated, trans in grams except kcal, sodium in mg. "
                  "Omit missing or uncertain numbers. Use null for missing text."
                  if mode == "label" else
                  "Identify distinct visible foods including Indian dishes. Output JSON {items:[{name, "
                  "box:[left,top,right,bottom],grams,alternatives:[names]}]}. Normalize coordinates to 0..1. "
                  "Use null grams without scale evidence. Empty items for non-food. No nutrition or safety claims.")
        body = {"model": os.environ["VISION_MODEL"], "response_format": {"type": "json_object"},
                "messages": [{"role": "user", "content": [{"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": encode_data_url(image, max_side=1280, quality=88)}}]}]}
        response = httpx.post(os.environ["VISION_URL"], json=body, timeout=22,
                              headers={"Authorization": "Bearer " + os.environ["VISION_KEY"]})
        response.raise_for_status()
        text = response.json()["choices"][0]["message"]["content"]
        result = {"model": os.environ["VISION_MODEL"], "items": []}
        if mode == "label":
            return {**result, "label": Label.model_validate_json(text).model_dump()}
        for item in Meal.model_validate_json(text).items:
            l, t, r, b = item.box
            polygon = [[x * image.width, y * image.height] for x, y in [(l,t),(r,t),(r,b),(l,b)]]
            result["items"].append({**item.model_dump(exclude={"box"}), "polygon": polygon, "uncertain": True})
        return result


def inspect_produce(image, produce, registry, defect):
    if not registry.stage2:
        unavailable("Freshness model unavailable.")
    prediction = registry.stage2.predict([image], tta=settings.enable_tta)
    scores = prediction.freshness_probs[0]
    target = int(scores.argmax())
    uncertain = float(scores[target]) < settings.uncertain_threshold
    status = "uncertain" if uncertain else ("spoilage" if target else "clear")
    explainer = registry.explainer
    heat = explainer.explain(image, target) if explainer.available and settings.max_explained_items else ""
    return {"model": settings.stage2_onnx.name, "method": explainer.method if heat else "none",
            "heat": heat, "defects": [d.bbox for d in defect.predict(image)] if defect else None,
            "items": [{"name": produce, "freshness": status, "freshConfidence": float(scores[target]),
                       "uncertain": uncertain, "polygon": [], "alternatives": []}]}
