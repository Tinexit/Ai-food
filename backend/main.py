"""Stateless inference boundary. No user tokens, account data or images are stored."""
import asyncio
import hmac
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, File, Request, UploadFile
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from config import settings
from food_gate import FoodGate, prepare_models
from indian import IndianMeals
from image_utils import ImageDecodeError, load_image, assess_quality
from inference import ModelRegistry, Stage1Segmenter, PipelineError, FoodInspectionPipeline
from recognition import LocalDetector, VisionProvider, inspect_produce

logger = logging.getLogger("nutrilens")


@asynccontextmanager
async def lifespan(app: FastAPI):
    prepare_models(settings.models_dir, bool(os.getenv("VERCEL")))
    app.state.gate = FoodGate(settings.models_dir)
    app.state.meals = IndianMeals(app.state.gate.features)
    app.state.registry = ModelRegistry(settings)
    app.state.lock = asyncio.Lock()  # Torch hooks must never overlap between requests.
    path = settings.models_dir / "defect.onnx"
    app.state.defect = Stage1Segmenter(path, settings.onnx_threads, 0.4, 0.45) if path.is_file() else None
    yield


app = FastAPI(title="NutriLens AI", version="2.2", lifespan=lifespan)


def failure(code, message, status):
    return JSONResponse({"code": code, "message": message}, status_code=status)


@app.middleware("http")
async def authenticate(request: Request, call_next):
    if request.method == "POST":
        secret = os.getenv("INFERENCE_SECRET")
        if not secret or not hmac.compare_digest(request.headers.get("authorization", ""), "Bearer " + secret):
            return failure("unauthorized", "Service authentication required.", 401)
        if int(request.headers.get("content-length", 0)) > 4_100_000:
            return failure("file_too_large", "Compress the image below 4 MB.", 413)
    start = time.monotonic()
    response = await call_next(request)
    response.headers["cache-control"] = "private,no-store"
    response.headers["x-request-id"] = uuid.uuid4().hex
    logger.info("request %s status %s duration %.3f", response.headers["x-request-id"],
                response.status_code, time.monotonic() - start)
    return response


@app.get("/health")
def health():
    registry = app.state.registry
    return {"status": "ok" if registry.stage1 and registry.stage2 else "degraded",
            "stage1_loaded": bool(registry.stage1), "stage2_loaded": bool(registry.stage2),
            "explanation_method": registry.explainer.method, "version": app.version,
            "vision": VisionProvider.ready(), "defect": bool(app.state.defect)}


def analyze(raw, mode, produce, provider):
    image = load_image(raw, max_side=settings.max_image_side)
    quality = assess_quality(image, blur_reject=settings.blur_reject_threshold,
                             blur_warn=settings.blur_warn_threshold,
                             dark_reject=settings.dark_reject_threshold,
                             bright_reject=settings.bright_reject_threshold)
    registry = app.state.registry
    if not quality.acceptable:
        raise FoodInspectionPipeline(registry)._quality_error(quality)
    screened = {} if mode == "label" else app.state.gate.screen(
        image, produce if mode == "freshness" else None,
        app.state.meals if mode == "meal" and provider == "local" else None)
    if screened is None:
        return failure("no_food_detected", "Please upload a clear photo of food without faces or unrelated objects.", 422)
    if mode == "freshness":
        if not produce:
            return failure("unsupported_food", "Choose the raw fruit you photographed.", 422)
        result = inspect_produce(image, produce, registry, app.state.defect)
    elif provider == "vision":
        result = VisionProvider().predict(image, mode)
    elif mode == "label":
        return failure("unconfigured", "Label reading requires the optional vision provider.", 503)
    else:
        result = screened or LocalDetector(registry.stage1).predict(image, mode)
    if not result.get("items") and not result.get("label"):
        return failure("no_food_detected", "Please upload a clearer food photo or add the food manually.", 422)
    return {**result, "width": image.width, "height": image.height,
            "quality": quality.model_dump(), "version": app.version}


@app.post("/api/predict")
async def predict(file: UploadFile = File(...), mode: Literal["meal", "freshness", "label"] = "meal",
                  produce: Literal["apple", "banana", "orange"] | None = None,
                  provider: Literal["local", "vision"] = "local"):
    raw = await file.read(4_000_001)
    if len(raw) > 4_000_000:
        return failure("file_too_large", "Compress the image below 4 MB.", 413)
    signatures = {"image/jpeg": b"\xff\xd8\xff", "image/png": b"\x89PNG\r\n\x1a\n", "image/webp": b"RIFF"}
    if not raw.startswith(signatures.get(file.content_type, b"")) or file.content_type not in signatures or (
            file.content_type == "image/webp" and raw[8:12] != b"WEBP"):
        return failure("unsupported_file", "Select a JPEG, PNG or WebP image.", 415)
    try:
        if app.state.lock.locked():
            return failure("busy", "The scanner is busy. Try again shortly.", 429)
        async with app.state.lock:
            return await run_in_threadpool(analyze, raw, mode, produce, provider)
    except ImageDecodeError:
        return failure("invalid_image", "Please choose another image.", 422)
    except PipelineError as exc:
        return JSONResponse({"code": exc.code, "message": exc.message, "message_hi": exc.message_hi},
                            status_code=exc.status_code)
    except Exception as exc:
        logger.error("inference failure %s", type(exc).__name__)
        return failure("inference_failed", "Analysis unavailable. Retry or enter foods manually.", 503)
