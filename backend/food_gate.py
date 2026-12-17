"""Conservative image screening. No face embeddings or images are retained."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen
import os
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

ORIGIN = "https://raw.githubusercontent.com/Tinexit/Ai-food/dd0922ad1f840c7ceda09544a76ecade6de8fdc8/models/weights/"
MOBILE = "mobilenetv2-7.onnx"
FACE = "face_detection_yunet_2023mar.onnx"
FILES = {
    MOBILE: ("https://media.githubusercontent.com/media/onnx/models/main/validated/vision/classification/mobilenet/model/",
             "c1c513582d56afceff8516c73804e484c81c6a830712ab6d682253f4a3cd042f"),
    FACE: ("https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/",
           "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"),
    "stage1_seg.onnx": (ORIGIN, "a440971168c5be70a1353ab1bc83ab9544bb584b0ed28068bf3c8bd6f61c4b73"),
    "stage2_freshness.onnx": (ORIGIN, "88b64b6be9e39c87eea62845bb4fc46d5a359b7d5d0a6b93e994e22c78e432f9"),
}


def fetch_model(name, directory):
    dest = Path(directory) / name
    url, expected = FILES[name]
    dest.parent.mkdir(exist_ok=True, parents=True)
    if dest.is_file() and sha256(dest.read_bytes()).hexdigest() == expected:
        return
    with NamedTemporaryFile(dir=dest.parent, delete=False) as f:
        tmp = Path(f.name)
    try:
        digest = sha256()
        with urlopen(url + name, timeout=24) as src, tmp.open("wb") as out:
            while block := src.read(1024 * 1024):
                digest.update(block)
                out.write(block)
        if digest.hexdigest() != expected:
            raise ValueError("Model checksum mismatch")
        os.replace(tmp, dest)
    finally:
        tmp.unlink(missing_ok=True)


def prepare_models(directory, all_models=False):
    names = list(FILES) if all_models else [MOBILE, FACE]
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda name: fetch_model(name, directory), names))


class FoodGate:
    def __init__(self, directory):
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 2
        self.face, self.object = [ort.InferenceSession(str(directory / name), opt,
                                 providers=["CPUExecutionProvider"]) for name in (FACE, MOBILE)]

    def features(self, image):
        crop = ImageOps.fit(image.convert("RGB"), (224,224), Image.Resampling.BILINEAR)
        rgb = np.asarray(crop) / 255
        x = ((rgb - [0.485,0.456,0.406]) / [0.229,0.224,0.225]).astype("float32")
        return self.object.run(None, {"data": x.transpose(2,0,1)[None]})[0].flatten()

    def screen(self, image, produce=None, meals=None):
        square = ImageOps.pad(image.convert("RGB"), (640, 640), Image.Resampling.BILINEAR)
        bgr = np.asarray(square, dtype=np.float32)[:, :, ::-1]
        scores = self.face.run(["cls_8","cls_16","cls_32","obj_8","obj_16","obj_32"],
                               {"input": bgr.transpose(2,0,1)[None]})
        if any(np.max(a * b) > 0.75 ** 2 for a, b in zip(scores[:3], scores[3:])):
            return None
        logits = self.features(image)
        probs = np.exp(logits - logits.max())
        probs /= probs.sum()
        # ImageNet food, fruit, produce, drinks and tableware classes.
        fruit = float(probs[948:958].sum())
        if produce:
            # User confirms the fruit variety. Screen for fruit as a category.
            return {} if fruit > 0.35 else None
        if fruit > 0.70:
            # The six-class meal segmenter has no fruit classes. Do not force
            # fruit into a plate category or attribute nutrients to a guess.
            names = {948:"Apple",949:"Strawberry",950:"Orange",951:"Lemon",
                     952:"Fig",953:"Pineapple",954:"Banana",956:"Custard apple",957:"Pomegranate"}
            best = int(probs.argmax())
            suggestions = sorted(names, key=lambda i: -probs[i])
            specific = best in names and probs[best] > 0.92
            return {"model": MOBILE, "items": [{
                "name": names[best] if specific else "Fruit · select type",
                "confidence": min(1.,float(probs[best]) if specific else fruit),
                "polygon": [], "uncertain": not specific,
                "alternatives": [names[i] for i in suggestions if not specific or i != best][:3],
            }]}
        food = probs[924:970].sum() + probs[[809,659,813,899,879,504,441]].sum()
        if meals is not None and food > .20:
            suggestion = meals.predict(image, logits)
            if suggestion:
                return suggestion
        elif meals is not None and food > .06 and meals.scores(logits)[15] > .22:
            # A full tray can look like tableware. Require independent food
            # evidence from two regions before accepting this weaker gate.
            suggestion = meals.predict(image,logits)
            verified = 0
            for item in (suggestion or {}).get("items",[]):
                pts = item["polygon"]
                if not pts:
                    continue
                z = self.features(image.crop(pts[0]+pts[2]))
                p = np.exp(z-z.max())
                if p[924:970].sum() > .35*p.sum():
                    verified += 1
                if verified >= 2:
                    return suggestion
        return {} if food > 0.7 or (food > 0.2 and 924 <= probs.argmax() < 970) else None
