FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 MODELS_DIR=/app/models/weights EXPLAIN_MODE=occlusion
WORKDIR /app/backend
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/*.py ./
COPY backend/indian.npz backend/plates.onnx backend/thali.npz ./
RUN python -c "from food_gate import prepare_models; prepare_models('/app/models/weights')"
COPY models/weights/stage1_seg.onnx models/weights/stage2_freshness.onnx models/weights/model_metadata.json /app/models/weights/
RUN useradd --create-home --uid 10001 lens
USER lens
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 CMD python -c "import urllib.request,json; assert json.load(urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=3))['status']=='ok'"
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000","--workers","1","--no-access-log"]
