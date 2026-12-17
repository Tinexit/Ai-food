import io
from pathlib import Path
import pytest
from PIL import Image


def photo(client, data, query="", mime="image/jpeg"):
    return client.post("/api/predict" + query, files={"file": ("photo.jpg", data, mime)})


def test_private(client, sample_image_bytes):
    assert client.get("/health").json()["stage1_loaded"]
    assert client.post("/api/predict", headers={"Authorization": ""}).status_code == 401
    assert client.get("/api/scans").status_code == 404
    assert client.get("/static/scans/a.jpg").status_code == 404
    assert client.post("/auth/login").status_code == 404


@pytest.mark.parametrize("data,mime,status", [(b"text", "image/jpeg", 415), (b"a"*4100000,"image/jpeg",413),
                                              (b"\xff\xd8\xff", "image/jpeg", 422)])
def test_bad_file(client,data,mime,status):
    assert photo(client,data,mime=mime).status_code == status


@pytest.mark.parametrize("colour,code", [(0,"image_too_dark"),(255,"image_too_bright")])
def test_quality(client,colour,code):
    buf = io.BytesIO()
    Image.new("L",(640,480),colour).save(buf,"PNG")
    assert photo(client,buf.getvalue(),mime="image/png").json()["code"] == code


def test_produce_only(client,sample_image_bytes):
    assert photo(client,sample_image_bytes,"?mode=freshness&produce=rice").status_code == 422
    result = photo(client,sample_image_bytes,"?mode=freshness&produce=apple").json()
    item = result["items"][0]
    assert item["freshness"] in {"uncertain","clear","spoilage"}
    assert 0 <= item["freshConfidence"] <= 1
    assert "confidence" not in item


@pytest.mark.parametrize("query", ["?mode=meal", "?mode=freshness&produce=apple"])
def test_non_food_cannot_be_logged_as_a_detection(client,query):
    landscape = Path(__file__).resolve().parents[2] / "frontend/public/valley.webp"
    response = photo(client, landscape.read_bytes(), query, mime="image/webp")
    assert response.status_code == 422
    assert response.json()["code"] == "no_food_detected"
    assert "photo of food" in response.json()["message"]
    assert "items" not in response.json()


def test_real_multi_item_onnx(client):
    root = Path(__file__).resolve().parents[2]
    plates = sorted((root/"datasets/rasoi-dataset/images/val").glob("*.jpg"))
    samples = sorted((root/"frontend/public/samples").glob("*.jpg"))
    for path in plates[:6] + samples:
        result = photo(client,path.read_bytes()).json()
        if len(result.get("items",[])) >= 2:
            for item in result["items"]:
                assert 0 <= item["confidence"] <= 1 and len(item["polygon"]) >= 3
                assert "freshness" not in item
            return
    pytest.fail("No multi-region result")


def test_occlusion(client,sample_image_bytes,monkeypatch):
    from main import app
    from explain import OcclusionExplainer
    registry = app.state.registry
    monkeypatch.setattr(registry, "explainer", OcclusionExplainer(registry.stage2))
    result = photo(client,sample_image_bytes,"?mode=freshness&produce=apple").json()
    assert result["method"]=="occlusion" and result["heat"].startswith("data:image/")
