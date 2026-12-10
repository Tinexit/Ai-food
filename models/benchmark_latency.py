"""Measure Stage 1, Stage 2 and full-pipeline CPU latency on bundled samples.

This is a measurement tool, not a benchmark of every phone photo. It uses the
24 demo images in `frontend/public/samples/` and reports median/p95/max for:

  * Stage 1 segmentation alone,
  * Stage 2 on the same crops the pipeline uses (capped at MAX_DETECTIONS),
  * the complete `FoodInspectionPipeline.inspect` call (validation, quality
    gates, segmentation, classification, nutrition, response assembly).

Run from the repository root with the backend virtualenv:

    backend\\.venv\\Scripts\\python.exe models\\benchmark_latency.py --passes 2

The first pass is a warm-up and is not recorded. Timings vary with CPU load;
keep `EXPLAIN_MODE=none` when comparing runs.
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE / "backend"))

from config import Settings  # noqa: E402
from image_utils import safe_crop  # noqa: E402
from inference import FoodInspectionPipeline, ModelRegistry, PipelineError  # noqa: E402

from PIL import Image  # noqa: E402

SAMPLES = BASE / "frontend" / "public" / "samples"
OUTPUT = BASE / "models" / "reports" / "latency_breakdown.json"


def percentile(values: list[float], fraction: float) -> float:
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, int(round(fraction * (len(ordered) - 1)))))
    return ordered[index]


def describe(values: list[float]) -> dict[str, float]:
    if not values:
        return {"median": 0.0, "p95": 0.0, "max": 0.0, "runs": 0}
    return {
        "median": round(statistics.median(values), 1),
        "p95": round(percentile(values, 0.95), 1),
        "max": round(max(values), 1),
        "runs": len(values),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--passes", type=int, default=2)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument(
        "--explain", choices=["auto", "occlusion", "none"], default="none"
    )
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()

    settings = Settings(explain_mode=args.explain, max_explained_items=1)
    registry = ModelRegistry(settings)
    pipeline = FoodInspectionPipeline(registry)
    if not registry.stage1 or not registry.stage2:
        print("[!] Both stages must load before benchmarking.", file=sys.stderr)
        return 2

    images = sorted(SAMPLES.glob("*.jpg"))
    if args.limit:
        images = images[: args.limit]
    if not images:
        print(f"[!] No sample images in {SAMPLES}", file=sys.stderr)
        return 2

    # Warm both ONNX sessions and the full pipeline before timing.
    warm_image = Image.open(images[0]).convert("RGB")
    warm_detections = registry.stage1.predict(warm_image)
    registry.stage2.predict(
        [
            safe_crop(warm_image, detection.bbox)
            for detection in warm_detections[: settings.max_detections]
        ]
    )
    try:
        pipeline.inspect(images[0].read_bytes(), "en", "Adult")
    except PipelineError:
        pass

    stage1_ms: list[float] = []
    stage2_ms: list[float] = []
    full_ms: list[float] = []
    pipeline_errors: list[dict[str, str]] = []
    detected: list[int] = []

    passes = max(1, args.passes)
    for pass_index in range(passes + 1):
        record = pass_index > 0
        for path in images:
            image = Image.open(path).convert("RGB")

            started = time.perf_counter()
            detections = registry.stage1.predict(image)
            if record:
                stage1_ms.append((time.perf_counter() - started) * 1000.0)

            crops = [
                safe_crop(image, detection.bbox)
                for detection in detections[: settings.max_detections]
            ]
            started = time.perf_counter()
            registry.stage2.predict(crops)
            if record:
                stage2_ms.append((time.perf_counter() - started) * 1000.0)
                detected.append(len(detections))

    # Run the full pipeline in a separate loop so stage micro-benchmarks do not
    # add extra model calls between these samples.
    for pass_index in range(passes + 1):
        record = pass_index > 0
        for path in images:
            started = time.perf_counter()
            try:
                pipeline.inspect(path.read_bytes(), "en", "Adult")
            except PipelineError as exc:
                if record:
                    pipeline_errors.append({"image": path.name, "code": exc.code})
                continue
            if record:
                full_ms.append((time.perf_counter() - started) * 1000.0)

    report = {
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "samples": str(SAMPLES.relative_to(BASE)),
        "images": len(images),
        "passes": passes,
        "warmup_pass": True,
        "explain_mode": settings.explain_mode,
        "onnx_threads": settings.onnx_threads,
        "max_detections": settings.max_detections,
        "stage1": {
            "model": "active Stage 1 ONNX",
            "ms": describe(stage1_ms),
        },
        "stage2": {
            "model": "active Stage 2 ONNX",
            "crops_capped_at": settings.max_detections,
            "ms": describe(stage2_ms),
        },
        "full_pipeline": {
            "ms": describe(full_ms),
            "errors": len(pipeline_errors),
            "error_rows": pipeline_errors[:20],
        },
        "detections": describe([float(value) for value in detected]),
        "note": (
            "Bundled demo images, CPU only. Stage timings are measured in "
            "separate loops and are not additive to the full-pipeline number. "
            "This is a regression tripwire, not a phone-camera benchmark."
        ),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(
        "stage1 median={s1} ms | stage2 median={s2} ms | "
        "full median={full} ms | full p95={p95} ms".format(
            s1=report["stage1"]["ms"]["median"],
            s2=report["stage2"]["ms"]["median"],
            full=report["full_pipeline"]["ms"]["median"],
            p95=report["full_pipeline"]["ms"]["p95"],
        )
    )
    print(f"Saved {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
