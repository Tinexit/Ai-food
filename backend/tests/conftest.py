from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

_TMP = Path(tempfile.mkdtemp(prefix="foodsense-tests-"))
os.environ["DB_PATH"] = str(_TMP / "test.db")
os.environ["STATIC_DIR"] = str(_TMP / "static")
os.environ["MODELS_DIR"] = str(ROOT / "models" / "weights")
os.environ["JWT_SECRET"] = "test-secret-only"
os.environ["EXPLAIN_MODE"] = "none"
os.environ["ONNX_THREADS"] = "1"


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def sample_image_bytes() -> bytes:
    return (ROOT / "frontend" / "public" / "samples" / "fresh_apple.jpg").read_bytes()
