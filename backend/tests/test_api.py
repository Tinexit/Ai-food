from __future__ import annotations

import io
import uuid

from PIL import Image


def _png_bytes(color: tuple[int, int, int] = (30, 120, 40)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (640, 480), color).save(buffer, format="PNG")
    return buffer.getvalue()


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] in {"ok", "degraded"}
    assert "stage2_loaded" in body


def test_unsupported_file(client):
    response = client.post(
        "/api/predict",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert response.status_code == 415
    assert response.json()["code"] == "unsupported_file"


def test_file_too_large(client):
    response = client.post(
        "/api/predict",
        files={
            "file": (
                "huge.jpg",
                b"\xff" * (11 * 1024 * 1024),
                "image/jpeg",
            )
        },
    )
    assert response.status_code == 413
    assert response.json()["code"] == "file_too_large"


def test_dark_image_rejected(client):
    response = client.post(
        "/api/predict",
        files={"file": ("dark.png", _png_bytes((4, 4, 4)), "image/png")},
    )
    assert response.status_code == 422
    assert response.json()["code"] == "image_too_dark"


def test_predict_contract(client, sample_image_bytes):
    response = client.post(
        "/api/predict?lang=en&target_age_group=Adult",
        files={"file": ("fresh_apple.jpg", sample_image_bytes, "image/jpeg")},
    )
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["plate_verdict"] in {"Safe", "Caution", "Unsafe"}
    assert body["items"]
    first = body["items"][0]
    assert first["quality_class"] in {"Fresh", "Rotten", "Uncertain"}
    assert 0 <= first["confidence"] <= 1
    assert len(first["bbox"]) == 4
    assert "nutrition" in first
    assert "message" in body
    assert "verdict_summary" in body
    # Backward-compatible aliases must remain.
    assert "food_name" in body
    assert "gradcam_heatmap_base64" in body


def test_explainer_is_limited_and_labelled(client, sample_image_bytes):
    from main import app

    class FakeExplainer:
        available = True
        method = "occlusion"

        def explain(self, _crop, _target_class):
            return "data:image/png;base64,AAAA"

    pipeline = app.state.pipeline
    original = pipeline.registry.explainer
    pipeline.registry.explainer = FakeExplainer()
    try:
        response = client.post(
            "/api/predict?lang=en&target_age_group=Adult",
            files={"file": ("fresh_apple.jpg", sample_image_bytes, "image/jpeg")},
        )
    finally:
        pipeline.registry.explainer = original

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["explanation_method"] == "occlusion"
    explained = [item for item in body["items"] if item["gradcam_base64"]]
    assert len(explained) == 1


def test_auth_and_history(client, sample_image_bytes):
    email = f"test-{uuid.uuid4().hex[:10]}@example.com"
    password = "SecurePass123!"

    signup = client.post(
        "/auth/signup",
        json={
            "email": email,
            "password": password,
            "default_age_group": "Child",
            "dietary_preference": "Vegetarian",
        },
    )
    assert signup.status_code == 201, signup.text
    token = signup.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    me = client.get("/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == email

    profile = client.put(
        "/auth/profile",
        headers=headers,
        json={"default_age_group": "Elderly"},
    )
    assert profile.status_code == 200
    assert profile.json()["default_age_group"] == "Elderly"

    prediction = client.post(
        "/api/predict?lang=hi&target_age_group=Elderly",
        headers=headers,
        files={"file": ("fresh_apple.jpg", sample_image_bytes, "image/jpeg")},
    )
    assert prediction.status_code == 200, prediction.text
    assert prediction.json()["language"] == "hi"

    history = client.get("/api/scans", headers=headers)
    assert history.status_code == 200
    scans = history.json()
    assert len(scans) == 1
    scan_id = scans[0]["id"]
    assert scans[0]["target_age_group"] == "Elderly"

    deleted = client.delete(f"/api/scans/{scan_id}", headers=headers)
    assert deleted.status_code == 204
    assert client.get("/api/scans", headers=headers).json() == []


def test_login_rejects_bad_password(client):
    email = f"bad-{uuid.uuid4().hex[:10]}@example.com"
    client.post(
        "/auth/signup",
        json={"email": email, "password": "CorrectPass123!"},
    )
    response = client.post(
        "/auth/login",
        json={"email": email, "password": "WrongPass123!"},
    )
    assert response.status_code == 401
