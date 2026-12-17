"""Local Indian dish suggestions. Raw ridge and objectness scores are not probabilities."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from inference import _nms, _session

SINGLE = ("Biryani", "Chole bhature", "Dabeli", "Dal", "Dhokla", "Dosa", "Jalebi",
          "Kathi roll", "Kofta", "Naan", "Pakora", "Paneer", "Pani puri", "Pav bhaji", "Vada pav")
GROUP = ("Side dish", "Indian flatbread", "Curry", "Rice dish", "Salad", "Accompaniment")
OPTIONS = ([], ["Roti", "Naan", "Paratha"], ["Dal", "Paneer curry", "Chole"],
           ["Cooked rice", "Biryani", "Vegetable pulao"], [], ["Plain curd", "Papad"])
REGION_NAMES = ("Side dish", "Roti", "Cooked rice", "Kachumber salad", "Dal",
                "Paneer curry", "Plain curd", "Curry", "Naan", "Biryani")
SWAPS = {
    1: ["Paratha","Naan"], 2: ["Vegetable pulao","Biryani"], 3: ["Cucumber","Tomato","Onion"],
    4: ["Chole","Paneer curry","Mixed vegetable (sabzi)"],
    5: ["Paneer","Dal","Mixed vegetable (sabzi)"], 6: ["Cucumber raita","Plain curd"],
    7: ["Dal","Paneer curry","Mixed vegetable (sabzi)"], 8: ["Roti","Paratha"],
    9: ["Cooked rice","Vegetable pulao"],
}


def pale_blocks(crop):
    """Look for compact light-colored blocks away from the rim, never proof of dairy."""
    rgb = np.asarray(crop.resize((48,48)),dtype=float)[4:-4,4:-4]
    r,g,b = rgb.transpose(2,0,1)
    mask = (r>175) & (g>150) & (b>95) & (r>=g) & (g>=b) & (r-b<100)
    # Ignore scattered highlights, long utensils, and bright background edges.
    for y,x in zip(*np.where(mask)):
        if not mask[y,x]:
            continue
        points = []
        todo = [(y,x)]
        while todo:
            j,i = todo.pop()
            if not (0 <= j < 40 and 0 <= i < 40 and mask[j,i]):
                continue
            mask[j,i] = False
            points.append((j,i))
            todo.extend([(j-1,i),(j+1,i),(j,i-1),(j,i+1)])
        ys,xs = zip(*points)
        h,w = max(ys)-min(ys)+1,max(xs)-min(xs)+1
        if (min(xs)>0 and min(ys)>0 and max(xs)<39 and max(ys)<39 and
                4 <= min(w,h) and max(w,h) <= 16 and .6 < w/h < 1.65
                and len(points) >= .55*w*h):
            return True
    return False


class IndianMeals:
    def __init__(self, features=None):
        self.features = features
        with np.load(Path(__file__).with_name("thali.npz")) as head:
            self.center, self.head = head["mean"], head["weights"]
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

    def proposals(self, image, regions):
        # A second scale gives large chapatis and rice portions more context.
        w,h = image.size
        dx,dy = int(w*.14),int(h*.14)
        padded = ImageOps.expand(image, (dx,dy), fill=(114,114,114))
        extra = []
        for score,c,(l,t,r,b) in self.regions(padded):
            box = [max(0,l-dx),max(0,t-dy),min(w,r-dx),min(h,b-dy)]
            if score >= .48 and box[2]-box[0] > w*.12 and box[3]-box[1] > h*.12:
                extra.append((score*.91,c,box))
        pool = regions + extra
        if not pool:
            return []
        boxes = np.array([r[2] for r in pool],dtype=float)
        scores = np.array([r[0] for r in pool])
        return [pool[i] for i in _nms(boxes,scores,.30)][:12]

    def classify(self, image, region):
        _, group, box = region
        crop = image.crop(box)
        x = self.features(crop) - self.center
        scores = (x / max(np.linalg.norm(x),1e-6)) @ self.head
        # Use the detector's coarse label as a weak prior only.
        if group in (1,3,4):
            scores[{1:1,3:2,4:3}[group]] += .10
        if group == 2:
            scores[[4,5,7]] += .035
        # The center avoids most of the rim and table in bowl detections.
        rgb = np.asarray(crop.resize((32,32)),dtype=float)[6:26,6:26]
        white = ((rgb.min(2)>130) & (np.ptp(rgb,axis=2)<42)).mean()
        if white < .18:
            scores[6] = -1
        elif white > .5 and scores[6] > .12:
            scores[6] += .11
        best, runner = scores.argsort()[::-1][:2]
        if best in (4,5,7):
            single = self.scores(x+self.center)
            if scores[4] > .23 and single[3] > single[11] and single[3] > .12:
                best = 4
            elif (scores[5] > .26 and single[11] > .13 and single[11] > single[3]+.06
                  and ((scores[5] > .35 and single[11] > .25) or pale_blocks(crop))):
                best = 5
            elif best == 5:
                best = 7
        if best == 0 or scores[best] < .20:
            return None
        if best in (1,2,3,4,5,6) and scores[best] < .25 and scores[best]-scores[runner] < .04:
            return None
        result = self.item(best,box)
        result["_rank"] = float(scores[best])
        return result

    @staticmethod
    def item(best, box):
        name = REGION_NAMES[best]
        alternatives = [n for n in SWAPS[best] if n != name]
        l,t,r,b = box
        return {"name": name, "alternatives": alternatives,
                "polygon": [[l,t],[r,t],[r,b],[l,b]], "uncertain": True}

    def staples(self,image,items):
        """Check uncovered areas for large staples missed by the bowl detector."""
        w,h = image.size
        found = {}
        votes = {1:0,2:0}
        for u in (.23,.5,.77):
            for v in (.23,.5,.77):
                if any(l <= u*w <= r and t <= v*h <= b
                       for l,t,r,b in (it["polygon"][0]+it["polygon"][2] for it in items)):
                    continue
                box = [round((u-.22)*w),round((v-.22)*h),round((u+.22)*w),round((v+.22)*h)]
                x = self.features(image.crop(box))-self.center
                s = (x/max(np.linalg.norm(x),1e-6)) @ self.head
                k = s.argmax()
                if k not in votes or s[k] < .24:
                    continue
                votes[k] += 1
                if s[k] > found.get(k,(0,))[0]:
                    found[k] = (s[k],box)
        for k,(score,box) in found.items():
            if score < .40 and votes[k] < 2:
                continue
            if not any(it["name"] == REGION_NAMES[k] for it in items):
                items.insert(0,self.item(k,box))

    @staticmethod
    def reconcile(items):
        # Similar bowls are easy to confuse. Keep the strongest specific match
        # and let the diner choose the other curries before adding nutrition.
        seen = set()
        output = []
        for item in sorted(items,key=lambda it: -it.get("_rank",0)):
            item.pop("_rank",None)
            name = item["name"]
            if name in seen:
                if name in ("Dal","Paneer curry"):
                    item.update(name="Curry",alternatives=SWAPS[7])
                elif name != "Curry":
                    continue
            output.append(item)
            seen.add(name)
        return output[:10]

    def predict(self, image, logits):
        all_scores = self.scores(logits)
        scores = all_scores[:15]
        first, second, third = scores.argsort()[::-1][:3]
        regions = self.regions(image)
        items = []
        if (self.features and len(regions) >= 2 and all_scores[15] > .05 and
                (all_scores[15] > .22 or scores[first] < .34 or
                 (len(regions) >= 5 and scores[first] < .42))):
            for region in self.proposals(image,regions):
                item = self.classify(image,region)
                if item:
                    items.append(item)
            self.staples(image,items)
            return {"model":"NutriLens Thali v2", "items":self.reconcile(items)}
        if (not self.features and len(regions) >= 2 and any(c in (1,2,3,4) for _,c,_ in regions)
                and (all_scores[15] > .22 or scores[first] < .34)):
            for _, cls, (l,t,r,b) in regions:
                items.append({"name": GROUP[cls], "alternatives": OPTIONS[cls],
                              "polygon": [[l,t],[r,t],[r,b],[l,b]], "uncertain": True})
        elif scores[first] >= .30 and scores[first]-scores[second] >= .07 and scores[first] > all_scores[15]:
            items.append({"name": SINGLE[first], "alternatives": [SINGLE[second],SINGLE[third]],
                          "polygon": [], "uncertain": True})
        return {"model": "NutriLens Indian Meals v1", "items": items} if items else None
