"""Train a small region classifier using the v1 training partition only."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from train_plates import heldout

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from food_gate import FoodGate

# Visually checked curd/raita-like training regions. Annotation indices are
# tied to the first variant only, since other variants can reorder boxes.
CURD = {"100_png": [2], "102_png": [2], "33_png": [3], "49_png": [1],
        "4_png": [2], "51_png": [0], "69_png": [0], "73_png": [20,21,22,23],
        "77_png": [1], "78_png": [1], "92_png": [0], "9_png": [4],
        "6870316f-3124-40ca-b56a-7c108605ed06_JPG": [1],
        "69817f9e-74e0-45c4-9b1f-8ff0c863eb85_JPG": [0]}


def training_rows(gate):
    seen = set()
    for path in sorted((ROOT/"datasets/sohl").glob("*.jpg")):
        if heldout(path):
            continue
        group = path.name.split(".rf.")[0]
        image = Image.open(path).convert("RGB")
        W,H = image.size
        for j,(cls,x,y,w,h) in enumerate(np.loadtxt(path.with_suffix(".txt"), ndmin=2)):
            if min(w,h) < .07:
                continue
            label = {2:1, 10:2, 11:3, 0:4, 3:7}.get(cls, 0)
            if cls == 1 and group in CURD:
                if group in seen:
                    continue
                if j in CURD[group]:
                    label = 6
            region = image.crop((max(0,x-w/2)*W,max(0,y-h/2)*H,min(1,x+w/2)*W,min(1,y+h/2)*H))
            yield gate.features(region), label
        seen.add(group)
    for path in sorted((ROOT/"datasets/raw").glob("train-*.features.npz")):
        with np.load(path) as f:
            for x,c in zip(f["x"],f["y"]):
                if c in (3,11,9,0):
                    yield x, {3:4,11:5,9:8,0:9}[c]


if __name__ == "__main__":
    gate = FoodGate(ROOT/"models/weights")
    x,y = map(np.asarray,zip(*training_rows(gate)))
    print(np.bincount(y))
    mean = x.mean(0)
    x -= mean
    x /= np.linalg.norm(x,axis=1,keepdims=True).clip(1e-6)
    importance = np.sqrt(150/np.bincount(y)[y]).clip(.5,6)
    xt = x.T * importance
    weights = np.linalg.solve(xt @ x + np.eye(x.shape[1])*.6, xt @ np.eye(10)[y])
    np.savez(ROOT/"backend/thali.npz",mean=mean,weights=weights.astype("float32"))
