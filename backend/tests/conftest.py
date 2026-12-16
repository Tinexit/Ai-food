from __future__ import annotations

import os
import sys
import secrets
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

os.environ["INFERENCE_SECRET"] = secrets.token_urlsafe(32)
os.environ["MODELS_DIR"] = str(ROOT / "models" / "weights")
os.environ["EXPLAIN_MODE"] = "none"
os.environ["ONNX_THREADS"] = "1"


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from main import app

    with TestClient(app) as test_client:
        test_client.headers["authorization"] = "Bearer " + os.environ["INFERENCE_SECRET"]
        yield test_client


@pytest.fixture(scope="session")
def sample_image_bytes() -> bytes:
    return (ROOT / "frontend" / "public" / "samples" / "fresh_apple.jpg").read_bytes()
