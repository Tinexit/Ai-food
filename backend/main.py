"""FoodSense AI / NutriLens AI — FastAPI backend.

Run:
    uvicorn backend.main:app --reload --port 8000
or, from the backend directory:
    uvicorn main:app --reload --port 8000
"""

from __future__ import annotations

import logging
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import Depends, FastAPI, File, Query, Request, UploadFile, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from auth import (
    create_access_token,
    current_user,
    hash_password,
    optional_user,
    verify_password,
)
from config import settings
from db import (
    create_user,
    delete_scan,
    get_user_by_email,
    init_db,
    list_scans,
    save_scan,
    update_user,
)
from image_utils import ImageDecodeError, save_jpeg
from inference import FoodInspectionPipeline, ModelRegistry, PipelineError
from schemas import (
    AgeGroup,
    AuthResponse,
    ErrorResponse,
    HealthResponse,
    LanguageCode,
    LoginRequest,
    PredictResponse,
    ProfileUpdateRequest,
    ScanHistoryItem,
    SignupRequest,
    UserProfile,
)

logging.basicConfig(
    level=getattr(logging, settings.log_level, logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s :: %(message)s",
)
LOGGER = logging.getLogger("foodsense.api")

ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/bmp": ".bmp",
    "image/tiff": ".tiff",
}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings.static_dir.mkdir(parents=True, exist_ok=True)
    (settings.static_dir / "scans").mkdir(parents=True, exist_ok=True)
    init_db()
    started = time.perf_counter()
    registry = ModelRegistry(settings)
    app.state.registry = registry
    app.state.pipeline = FoodInspectionPipeline(registry)
    LOGGER.info(
        "Startup complete in %.0f ms (stage1=%s, stage2=%s, explainer=%s)",
        (time.perf_counter() - started) * 1000,
        bool(registry.stage1),
        bool(registry.stage2),
        registry.explainer.method,
    )
    if settings.jwt_secret.startswith("dev-only"):
        LOGGER.warning(
            "JWT_SECRET is the development default. Set a strong secret before deployment."
        )
    yield
    LOGGER.info("Shutting down FoodSense API")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Two-stage food freshness inspection with explainability, IFCT nutrition "
        "lookup and age-aware FSSAI/WHO screening alerts."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Processing-Ms", "X-Request-ID"],
)

settings.static_dir.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(settings.static_dir)), name="static")


@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    started = time.perf_counter()
    response = await call_next(request)
    elapsed = (time.perf_counter() - started) * 1000.0
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Processing-Ms"] = f"{elapsed:.1f}"
    LOGGER.info(
        "%s %s -> %s %.1f ms [%s]",
        request.method,
        request.url.path,
        response.status_code,
        elapsed,
        request_id,
    )
    return response


def _error(
    code: str,
    message: str,
    message_hi: str,
    status_code: int,
    *,
    retryable: bool = True,
    details: dict | None = None,
) -> JSONResponse:
    payload = ErrorResponse(
        code=code,
        message=message,
        message_hi=message_hi,
        retryable=retryable,
        details=details,
    )
    return JSONResponse(status_code=status_code, content=payload.model_dump())


@app.exception_handler(PipelineError)
async def pipeline_error_handler(_request: Request, exc: PipelineError) -> JSONResponse:
    return _error(
        exc.code,
        exc.message,
        exc.message_hi,
        exc.status_code,
        retryable=exc.retryable,
        details=exc.details,
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    message = str(first.get("msg", "Please check the request."))
    return _error(
        "invalid_request",
        f"Invalid request: {message}",
        f"अनुरोध अमान्य है: {message}",
        422,
        retryable=False,
        details={"errors": exc.errors()[:3]},
    )


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(
    _request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    detail = exc.detail
    if isinstance(detail, dict):
        message = str(detail.get("message", "Request failed."))
        code = str(detail.get("code", "http_error"))
        message_hi = str(detail.get("message_hi", message))
        retryable = bool(detail.get("retryable", False))
        details = detail.get("details")
    else:
        message = str(detail)
        code = "unauthorized" if exc.status_code == 401 else "http_error"
        message_hi = {
            "unauthorized": "कृपया दोबारा साइन इन करें।",
            "not_found": "अनुरोधित संसाधन नहीं मिला।",
        }.get(code, message)
        retryable = False
        details = None
    return _error(code, message, message_hi, exc.status_code, retryable=retryable, details=details)


@app.get("/", include_in_schema=False)
async def root() -> dict:
    return {
        "app": settings.app_name,
        "version": settings.app_version,
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", response_model=HealthResponse, tags=["system"])
async def health(request: Request) -> HealthResponse:
    registry: ModelRegistry = request.app.state.registry
    ready = bool(registry.stage1 and registry.stage2)
    return HealthResponse(
        status="ok" if ready else "degraded",
        app_version=settings.app_version,
        stage1_loaded=bool(registry.stage1),
        stage2_loaded=bool(registry.stage2),
        stage2_mode=registry.stage2_mode,
        gradcam_available=registry.explainer.method == "gradcam",
        explanation_method=registry.explainer.method,
        onnx_providers=registry.providers,
        onnx_threads=settings.onnx_threads,
    )


# ---------------------------------------------------------------------------
# Inference
# ---------------------------------------------------------------------------


async def _read_upload(file: UploadFile) -> bytes:
    extension = Path(file.filename or "").suffix.lower()
    if file.content_type not in ALLOWED_TYPES and extension not in ALLOWED_EXTENSIONS:
        raise PipelineError(
            "unsupported_file",
            "Please upload a JPG, PNG, WEBP, BMP or TIFF image.",
            "कृपया JPG, PNG, WEBP, BMP या TIFF फोटो अपलोड करें।",
            status_code=415,
            retryable=False,
            details={"content_type": file.content_type, "filename": file.filename},
        )

    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > settings.max_upload_bytes:
            raise PipelineError(
                "file_too_large",
                f"The image is larger than {settings.max_upload_bytes // (1024 * 1024)} MB. "
                "Please choose a smaller photo.",
                f"फोटो {settings.max_upload_bytes // (1024 * 1024)} MB से बड़ी है। छोटी फोटो चुनें।",
                status_code=413,
                retryable=False,
                details={"max_bytes": settings.max_upload_bytes},
            )
        chunks.append(chunk)
    if total == 0:
        raise PipelineError(
            "empty_file",
            "The uploaded file is empty.",
            "अपलोड की गई फाइल खाली है।",
            status_code=400,
            retryable=False,
        )
    return b"".join(chunks)


@app.post(
    "/api/predict",
    response_model=PredictResponse,
    responses={
        413: {"model": ErrorResponse},
        415: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
    tags=["inference"],
)
async def predict(
    request: Request,
    file: UploadFile = File(...),
    lang: LanguageCode = Query("en"),
    target_age_group: AgeGroup = Query("Adult"),
    user: UserProfile | None = Depends(optional_user),
) -> PredictResponse:
    raw = await _read_upload(file)
    pipeline: FoodInspectionPipeline = request.app.state.pipeline
    try:
        result, image = pipeline.inspect(raw, lang=lang, age_group=target_age_group)
    except ImageDecodeError as exc:
        raise PipelineError(
            "invalid_image",
            str(exc),
            "फाइल को फोटो के रूप में पढ़ा नहीं जा सका। दूसरी फोटो चुनें।",
            status_code=422,
            retryable=False,
        ) from exc

    first = result.items[0] if result.items else None
    image_url: str | None = None
    if user is not None and first is not None:
        filename = f"{uuid.uuid4().hex}.jpg"
        destination = settings.static_dir / "scans" / filename
        save_jpeg(image, str(destination))
        image_url = f"{settings.public_base_url.rstrip('/')}/static/scans/{filename}"
        details = result.model_dump()
        details["items"] = [
            {**item, "gradcam_base64": ""} for item in details.get("items", [])
        ]
        details.pop("gradcam_heatmap_base64", None)
        save_scan(
            user_id=user.id,
            image_url=image_url,
            food_name=first.label,
            target_age_group=target_age_group,
            quality_result=first.quality_class,
            quality_score=first.quality_score,
            calories=first.nutrition.calories_kcal,
            details=details,
        )

    return result


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------


@app.post("/auth/signup", response_model=AuthResponse, status_code=201, tags=["auth"])
async def signup(payload: SignupRequest) -> AuthResponse:
    if get_user_by_email(payload.email) is not None:
        raise StarletteHTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    user = create_user(
        email=payload.email,
        password_hash=hash_password(payload.password),
        default_age_group=payload.default_age_group,
        dietary_preference=payload.dietary_preference[:32],
    )
    return AuthResponse(
        access_token=create_access_token(user.id),
        token_type="bearer",
        user=user,
    )


@app.post("/auth/login", response_model=AuthResponse, tags=["auth"])
async def login(payload: LoginRequest) -> AuthResponse:
    record = get_user_by_email(payload.email)
    if record is None or not verify_password(payload.password, record[1]):
        raise StarletteHTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email or password is incorrect.",
        )
    user = record[0]
    return AuthResponse(
        access_token=create_access_token(user.id),
        token_type="bearer",
        user=user,
    )


@app.get("/auth/me", response_model=UserProfile, tags=["auth"])
async def me(user: UserProfile = Depends(current_user)) -> UserProfile:
    return user


@app.put("/auth/profile", response_model=UserProfile, tags=["auth"])
async def update_profile(
    payload: ProfileUpdateRequest,
    user: UserProfile = Depends(current_user),
) -> UserProfile:
    updated = update_user(
        user.id,
        default_age_group=payload.default_age_group,
        dietary_preference=(
            payload.dietary_preference[:32]
            if payload.dietary_preference is not None
            else None
        ),
    )
    if updated is None:
        raise StarletteHTTPException(status_code=404, detail="Account not found.")
    return updated


# ---------------------------------------------------------------------------
# Scan history
# ---------------------------------------------------------------------------


@app.get("/api/scans", response_model=list[ScanHistoryItem], tags=["history"])
async def scans(
    limit: int = Query(20, ge=1, le=100),
    user: UserProfile | None = Depends(optional_user),
) -> list[ScanHistoryItem]:
    # Without a token we deliberately return an empty list rather than leaking
    # another user's history. Signed-in users see only their own scans.
    if user is None:
        return []
    return list_scans(user.id, limit)


@app.delete("/api/scans/{scan_id}", status_code=204, tags=["history"])
async def remove_scan(
    scan_id: int,
    user: UserProfile = Depends(current_user),
) -> None:
    if not delete_scan(scan_id, user.id):
        raise StarletteHTTPException(status_code=404, detail="Scan not found.")
    return None


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
