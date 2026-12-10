# Build from the repository root:
#   docker build -f backend/Dockerfile -t foodsense-api .
#
# This image uses ONNX Runtime only. Add torch/torchvision with
# requirements-explain.txt if you need true Grad-CAM instead of the occlusion
# fallback.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app/backend \
    MODELS_DIR=/app/models/weights \
    DB_PATH=/app/data/foodsense.db \
    STATIC_DIR=/app/static

WORKDIR /app/backend

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY backend/ ./
COPY models/weights/ /app/models/weights/

RUN mkdir -p /app/data /app/static/scans \
    && useradd --create-home --uid 10001 appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).read()"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
