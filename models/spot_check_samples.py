"""Honest end-to-end spot check on the bundled sample photos.

These 24 images live in `frontend/public/samples/` and their filenames encode an
expected Fresh/Rotten label. They are demo images, likely drawn from the same
source distribution as the training crops. **They are not a real-phone test
set.** Treat the numbers as a regression tripwire, not as real-world accuracy.

Usage (from the repository root):

    backend\\.venv\\Scripts\\python.exe models\\spot_check_samples.py
    backend\\.venv\\Scripts\\python.exe models\\spot_check_samples.py --explain occlusion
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
from inference import FoodInspectionPipeline, ModelRegistry, PipelineError  # noqa: E402

SAMPLES = BASE / "frontend" / "public" / "samples"
REPORTS = BASE / "models" / "reports"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--explain", choices=["auto", "occlusion", "none"], default="none")
    parser.add_argument("--passes", type=int, default=2)
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    settings = Settings(explain_mode=args.explain, max_explained_items=1)
    registry = ModelRegistry(settings)
    pipeline = FoodInspectionPipeline(registry)
    print(
        f"stage1={'yolov8n-seg' if registry.stage1 else 'missing'} "
        f"stage2={registry.stage2_mode} explainer={registry.explainer.method}"
    )

    images = sorted(SAMPLES.glob("*.jpg"))
    if args.limit:
        images = images[: args.limit]

    results: list[dict] = []
    timings: list[float] = []
    correct = 0
    scored = 0

    passes = max(1, args.passes)
    for pass_index in range(passes):
        record = pass_index == passes - 1
        if record:
            timings.clear()
        for path in images:
            expected = "Fresh" if path.name.lower().startswith("fresh") else "Rotten"
            started = time.perf_counter()
            try:
                response, _ = pipeline.inspect(path.read_bytes(), lang="en", age_group="Adult")
            except PipelineError as exc:
                elapsed = (time.perf_counter() - started) * 1000.0
                if record:
                    timings.append(elapsed)
                    results.append(
                        {
                            "file": path.name,
                            "expected": expected,
                            "error": exc.code,
                            "message": exc.message,
                            "processing_ms": round(elapsed, 1),
                        }
                    )
                continue
            elapsed = (time.perf_counter() - started) * 1000.0

            first = response.items[0]
            matched = first.quality_class == expected
            if record:
                scored += 1
                correct += int(matched)
                timings.append(elapsed)
                results.append(
                    {
                        "file": path.name,
                        "expected": expected,
                        "verdict": response.plate_verdict,
                        "matched": matched,
                        "items": [
                            {
                                "label": item.label,
                                "label_localized": item.label_localized,
                                "quality": item.quality_class,
                                "confidence": item.confidence,
                                "label_confidence": item.label_confidence,
                                "label_source": item.label_source,
                                "grade": item.quality_grade,
                                "bbox": item.bbox,
                            }
                            for item in response.items
                        ],
                        "has_heatmap": bool(first.gradcam_base64),
                        "processing_ms": round(elapsed, 1),
                    }
                )

    errors = [entry for entry in results if "error" in entry]
    accuracy = correct / scored if scored else 0.0
    report = {
        "samples": str(SAMPLES.relative_to(BASE)),
        "images": len(images),
        "explain_mode": args.explain,
        "explainer_method": registry.explainer.method,
        "first_item_accuracy": round(accuracy, 4),
        "scored": scored,
        "pipeline_errors": len(errors),
        "latency_ms": {
            "median": round(statistics.median(timings), 1) if timings else None,
            "p95": round(
                sorted(timings)[max(0, int(len(timings) * 0.95) - 1)], 1
            )
            if timings
            else None,
            "max": round(max(timings), 1) if timings else None,
            "passes": max(1, args.passes),
        },
        "results": results,
        "warning": (
            "Bundled demo images with filename labels, not real phone photos. "
            "Do not quote this as real-world accuracy."
        ),
    }

    REPORTS.mkdir(parents=True, exist_ok=True)
    json_path = REPORTS / f"sample_spot_check_{args.explain}.json"
    json_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"\nfirst-item accuracy on {scored} images: {accuracy:.1%}")
    print(f"pipeline errors: {len(errors)}")
    print(
        "latency ms: median={median} p95={p95} max={max}".format(
            **{key: value for key, value in report["latency_ms"].items() if key != "passes"}
        )
    )
    for entry in results:
        if "error" in entry:
            print(f"  ERR  {entry['file']}: {entry['error']}")
        else:
            items = ", ".join(
                f"{item['label']}:{item['quality'][0]} {item['confidence']:.2f}"
                for item in entry["items"][:4]
            )
            mark = "OK " if entry["matched"] else "MISS"
            print(
                f"  {mark} {entry['file']:<26} -> {entry['verdict']:<8} "
                f"{entry['processing_ms']:>7.1f} ms | {items}"
            )
    print(f"\nSaved {json_path}")


if __name__ == "__main__":
    main()
