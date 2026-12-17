"""Local Indian dish suggestions. Raw ridge and objectness scores are not probabilities."""
from pathlib import Path

import numpy as np
from PIL import Image
from inference import _nms, _session

SINGLE = ("Biryani", "Chole bhature", "Dabeli", "Dal", "Dhokla", "Dosa", "Jalebi",
          "Kathi roll", "Kofta", "Naan", "Pakora", "Paneer", "Pani puri", "Pav bhaji", "Vada pav")
GROUP = ("Side dish", "Indian flatbread", "Curry", "Rice dish", "Salad", "Accompaniment")
OPTIONS = ([], ["Roti", "Naan", "Paratha"], ["Dal", "Paneer curry", "Chole"],
           ["Cooked rice", "Biryani", "Vegetable pulao"], [], ["Plain curd", "Papad"])


class IndianMeals:
    def __init__(self):
        with np.load(Path(__file__).with_name("indian.npz")) as head:
            self.mean, self.weights = head["mean"], head["weights"]
        self.detector = _session(Path(__file__).with_name("plates.onnx"), 2)

    def scores(self, logits):
        x = logits - self.mean
        return (x / max(np.linalg.norm(x), 1e-6)) @ self.weights

    def regions(self, image):
        pixels = np.asarray(image.resize((256,256), Image.Resampling.BILINEAR)) / 255
        rgb = ((pixels - [.485,.456,.406]) / [.229,.224,.225]).astype("float32")
        tensor = rgb.transpose(2,0,1)[None]
        z = self.detector.run(None, {"data": tensor})[0][0]
        mirror = self.detector.run(None, {"data": tensor[:,:,:,::-1]})[0][0][:,:,::-1]
        mirror[1] *= -1  # reverse the predicted horizontal center offset
        z = (z + mirror) / 2
        score = 1 / (1 + np.exp(-z[0].clip(-40,40)))
        y, x = np.where(score > .4)
        if not len(y):
            return []
        cx, cy = (x+.5+z[1,y,x])/16, (y+.5+z[2,y,x])/16
        w, h = np.exp(z[3:5,y,x].clip(-3,1))/6
        boxes = np.stack([cx-w,cy-h,cx+w,cy+h],axis=1).clip(0,1)
        boxes *= [image.width,image.height,image.width,image.height]
        candidates = []
        for i in _nms(boxes,score[y,x],.32):
            l,t,r,b = boxes[i].round().astype(int).tolist()
            if min(r-l,b-t) < .08*min(image.size):
                continue
            cls = int(z[5:,y[i],x[i]].argmax())
            candidates.append((float(score[y[i],x[i]]),cls,[l,t,r,b]))
        return candidates[:8]

    def predict(self, image, logits):
        all_scores = self.scores(logits)
        scores = all_scores[:15]
        first, second, third = scores.argsort()[::-1][:3]
        regions = self.regions(image)
        items = []
        if (len(regions) >= 2 and any(c in (1,2,3,4) for _,c,_ in regions)
                and (all_scores[15] > .22 or scores[first] < .34)):
            for _, cls, (l,t,r,b) in regions:
                items.append({"name": GROUP[cls], "alternatives": OPTIONS[cls],
                              "polygon": [[l,t],[r,t],[r,b],[l,b]], "uncertain": True})
        elif scores[first] >= .30 and scores[first]-scores[second] >= .07 and scores[first] > all_scores[15]:
            items.append({"name": SINGLE[first], "alternatives": [SINGLE[second],SINGLE[third]],
                          "polygon": [], "uncertain": True})
        return {"model": "NutriLens Indian Meals v1", "items": items} if items else None
