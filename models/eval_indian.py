"""Offline paired check of the two production paths, excluding augmented train siblings."""
from pathlib import Path
import sys
from hashlib import sha256
import numpy as np
import pyarrow.parquet as pq
from PIL import Image

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
from main import app, analyze
from fastapi.testclient import TestClient
from indian import SINGLE, GROUP
from inference import PipelineError


def run(raw, new):
    gate = app.state.gate
    original = gate.screen
    if not new:
        gate.screen = lambda im, produce, meals: original(im, produce)
    try:
        result = analyze(raw,"meal",None,"local")
        return result["items"] if isinstance(result,dict) else []
    except PipelineError:
        return []
    finally:
        gate.screen = original


def single(offset=0):
    data = root / "datasets/raw"
    seen = set()
    for cache in data.glob("train-*.features.npz"):
        seen.update(np.load(cache)["ids"])
    counts = np.zeros(15,int)
    results = np.zeros((2,15),int)
    returned = [0,0]
    for batch in pq.ParquetFile(next(data.glob("test-*.parquet"))).iter_batches(batch_size=16):
        for row in batch.to_pylist():
            raw, c = row["image"]["bytes"], row["label"]
            digest = sha256(raw).hexdigest()
            if digest in seen or counts[c] >= 5 + offset:
                continue
            seen.add(digest)
            counts[c] += 1
            if counts[c] <= offset:
                continue
            for new in (0,1):
                items = run(raw,new)
                returned[new] += bool(items)
                results[new,c] += bool(items and items[0]["name"].lower() == SINGLE[c].lower())
    print("Single images",(counts-offset).sum(),"returned",returned,"first correct",results.sum(1),results,flush=True)


def multi():
    metrics = np.zeros((2,5),int)
    groups = set()
    for f in sorted((root/"datasets/sohl").glob("*.jpg")):
        group = f.name.split(".rf.")[0]
        if int(sha256(group.encode()).hexdigest(),16)%5 != 0 or group in groups:
            continue
        groups.add(group)
        w,h = Image.open(f).size
        truth = []
        for c,x,y,b,d in np.loadtxt(f.with_suffix(".txt"),ndmin=2):
            cls = {2:1,3:2,10:3,11:4}.get(int(c))
            if cls:
                truth.append((cls, np.array([x-b/2,y-d/2,x+b/2,y+d/2])))
        if len(truth)<2:
            continue
        for new in (0,1):
            items = run(f.read_bytes(), new)
            unmatched = truth.copy()
            hits = 0
            for item in items:
                pts = np.asarray(item["polygon"])
                if not len(pts):
                    continue
                box = np.r_[pts.min(0),pts.max(0)]/[w,h,w,h]
                name = item["name"]
                cat = GROUP.index(name) if name in GROUP else {
                    "rice":3,"roti":1,"Roti":1,"Naan":1,"Dal":2,"Paneer curry":2,
                    "Cooked rice":3,"Biryani":3,"Kachumber salad":4}.get(name,-1)
                for i,(cls,target) in enumerate(unmatched):
                    inter = np.maximum(0,np.minimum(box[2:],target[2:])-np.maximum(box[:2],target[:2])).prod()
                    union = (box[2:]-box[:2]).prod()+(target[2:]-target[:2]).prod()-inter
                    if cat==cls and inter >= .5*union:
                        unmatched.pop(i)
                        hits+=1
                        break
            metrics[new] += [1,len(truth),len(items),hits,int(hits>=2)]
    print("plates, eligible boxes, all predictions, matched IoU50, plates with >=2 matches",metrics,flush=True)


if __name__ == "__main__":
    with TestClient(app):
        if "--second" in sys.argv:
            single(5)
        else:
            multi()
            single()
