import numpy as np
from PIL import Image
from indian import IndianMeals


def test_similar_bowls_do_not_double_count_paneer():
    items = [{"name":"Paneer curry","_rank":s,"polygon":[[i,i]]}
             for i,s in enumerate([.32,.64])]
    result = IndianMeals.reconcile(items)
    assert result[0]["polygon"] == [[1,1]]
    assert [r["name"] for r in result] == ["Paneer curry","Curry"]
    assert "Paneer curry" in result[1]["alternatives"]
    assert all("_rank" not in item for item in result)


def test_crop_labels_match_dish_names():
    assert [IndianMeals.item(i,[0,0,120,120])["name"] for i in (1,2,4,5,6)] == [
        "Roti","Cooked rice","Dal","Paneer curry","Plain curd"]


def test_plate_regions_are_clipped_and_deduplicated(monkeypatch):
    model = IndianMeals()
    class Detector:
        def run(self, outputs, feeds):
            z = np.zeros((1, 11, 16, 16), dtype=np.float32)
            z[:,0] = -10
            for x in (0,1,14,15):
                z[0,0,7,x] = 8 if x in (0,15) else 5
                z[0,8,7,x] = 3
            return [z]
    monkeypatch.setattr(model, "detector", Detector())
    image = Image.new("RGB", (640, 480))
    items = model.predict(image, model.mean)["items"]
    assert len(items) == 2
    for item in items:
        assert item["name"] == "Rice dish"
        assert item["uncertain"] and "confidence" not in item
        assert all(0 <= x <= 640 and 0 <= y <= 480 for x,y in item["polygon"])


def test_ambiguous_predictions_do_not_force_a_dish(monkeypatch):
    model = IndianMeals()
    monkeypatch.setattr(model, "regions", lambda image: [])
    scores = np.zeros(16)
    monkeypatch.setattr(model, "scores", lambda logits: scores)
    scores[0], scores[1] = .5, .49
    assert model.predict(None, None) is None
    scores[1] = .12
    item = model.predict(None, None)["items"][0]
    assert item["name"] == "Biryani"
    assert "confidence" not in item and "grams" not in item
