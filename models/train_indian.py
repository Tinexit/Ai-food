"""Train a small ridge classifier on frozen MobileNet outputs. Requires pyarrow."""
import io
import sys
import hashlib
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from food_gate import FoodGate

data = ROOT / "datasets/raw"
gate = FoodGate(ROOT / "models/weights")


def features(path):
    cache = path.with_suffix(".features.npz")
    if not cache.exists():
        rows = []
        for batch in pq.ParquetFile(path).iter_batches(batch_size=32):
            for row in batch.to_pylist():
                raw = row["image"]["bytes"]
                im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
                rows.append((gate.features(im), row["label"], hashlib.sha256(raw).hexdigest()))
        x, y, ids = zip(*rows)
        np.savez(cache, x=x, y=y, ids=ids)
    with np.load(cache) as f:
        return f["x"], f["y"], f["ids"]


def split(prefix, seen):
    x, y, ids = (np.concatenate(parts) for parts in zip(*[
        features(p) for p in sorted(data.glob(prefix + "-*parquet"))]))
    keep = [i for i, key in enumerate(ids) if key not in seen and not seen.add(key)]
    return x[keep].astype(float), y[keep]


if __name__ == "__main__":
    seen = set()
    x, y = split("train", seen)
    # Train a separate routing class on food plates. Hold out whole photo families.
    from train_plates import heldout
    plates = [gate.features(Image.open(p).convert("RGB"))
              for p in sorted((ROOT/"datasets/sohl").glob("*.jpg")) if not heldout(p)]
    x = np.vstack((x, plates))
    y = np.r_[y, np.full(len(plates), 15)]
    print("train", len(x), np.bincount(y), flush=True)
    mean = x.mean(axis=0)
    x -= mean
    x /= np.linalg.norm(x, axis=1, keepdims=True).clip(1e-6)
    targets = np.eye(16)[y]
    weights = np.linalg.solve(x.T @ x + 0.5 * np.eye(x.shape[1]), x.T @ targets)
    np.savez(ROOT / "backend/indian.npz", mean=mean.astype("float32"), weights=weights.astype("float32"))
    test, labels = split("test", seen)
    test -= mean
    test /= np.linalg.norm(test, axis=1, keepdims=True).clip(1e-6)
    scores = (test @ weights)[:, :15]
    print("test", len(test), "top1", (scores.argmax(1) == labels).sum(),
          "top3", (np.argsort(scores)[:, -3:] == labels[:, None]).any(1).sum())
