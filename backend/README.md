# FoodSense AI backend

FastAPI + ONNX Runtime backend for the two-stage food inspection pipeline.

## What it does

1. Validates the upload and applies EXIF rotation.
2. Rejects dark, overexposed and severely blurred photos.
3. Runs YOLO segmentation (`stage1_seg.onnx`) to find individual dishes.
4. Crops each dish and batches it through `stage2_freshness.onnx`.
5. Looks up nutrition with RapidFuzz (acceptance score >= 80).
6. Builds age-aware FSSAI/WHO screening alerts for Child / Adult / Elderly.
7. Adds Grad-CAM when the optional torch checkpoint is available, otherwise a
   clearly-labelled ONNX occlusion map.
8. Persists a scan for signed-in users.

The API is **additive** to the old contract: `items[]` is the new shape, while
root aliases such as `food_name` and `gradcam_heatmap_base64` remain present.

### Explainability modes

| `EXPLAIN_MODE` | Behaviour | Typical cost |
| :--- | :--- | :--- |
| `auto` (default) | Real Grad-CAM when `torch` and the `.pt` checkpoint are present; otherwise no heatmap | +80–150 ms/item when active |
| `occlusion` | ONNX occlusion sensitivity, honestly labelled `explanation_method: "occlusion"` | +0.6–1.5 s for the first item |
| `none` | No heatmap; fastest | 0 ms |

`MAX_EXPLAINED_ITEMS` defaults to 1 so large thalis stay responsive. Install
`requirements-explain.txt` to get true Grad-CAM. `/health` reports
`explanation_method` and only sets `gradcam_available: true` for real Grad-CAM,
not for the occlusion fallback.

## Measured performance (this machine, CPU)

Bundled-sample regression check, 24 demo photos in `frontend/public/samples`,
`ONNX_THREADS=4`, heatmaps off. Both commands use a warm-up pass and report the
recorded passes:

```powershell
python models\spot_check_samples.py --explain none --passes 2
python models\benchmark_latency.py --passes 2
```

| Metric | Value |
| :--- | :--- |
| Stage 1 alone, median | 108 ms |
| Stage 2, up to 8 crops, median | 534 ms |
| End-to-end latency, median | **666 ms** |
| End-to-end p95 / max | 924 ms / 1,255 ms |
| Pipeline errors | 0 / 24 |
| First-item freshness accuracy | **58.3%** (14 / 24) |

Repeat runs on the same machine produced medians between roughly 0.60 s and
0.72 s, so treat the millisecond values as a range, not a fixed guarantee.
`models/reports/latency_breakdown.json` and `sample_spot_check_none.json` hold
the latest raw measurements. Stage 2 on 8 crops dominates the budget; a
150 ms end-to-end target is not achievable with this two-stage FP32 pipeline on
this CPU, and the docs do not claim it is.

That 58.3% is an honest check of the bundled demo images, not a claim of
real-world accuracy. Stage 2 alone scores much higher on its isolated-crop
validation split (`datasets/processed/stage2_crops/val`, 820 images, no TTA):

- Accuracy **96.34%**, macro F1 **96.34%**
- Fresh precision/recall 95.89% / 96.83%, Rotten 96.80% / 95.85%
- ECE improved from **6.61% to 1.64%** after temperature scaling (T = 0.53)
- NLL improved from 0.154 to 0.1207

The gap between the two numbers is the point: isolated-crop validation is not a
real-phone test set. The current Stage 1 detector mislabels small produce
(single apples/bananas often become "Mixed vegetable"), so per-item names on
produce-only photos should be treated as approximate. Freshness is the Stage 2
output and is the more reliable signal.

### Known limitations

- Stage 1 is still the small YOLOv8n-seg artifact at 320×320 with 6 classes
  (`rice, egg, tomato, vegetable, roti, dal`). The 640 px YOLO11s-seg training
  script is supplied, but the artifact was not retrained here.
- Stage 2 is binary Fresh/Rotten. Produce-specific classes exist only for
  apple, banana and orange in the local dataset; the 14-produce pipeline
  requires external datasets that are not present in this checkout.
- Real Grad-CAM requires `torch` + `torchvision` and the `.pt` checkpoint.
  Without them the API returns no heatmap by default (`EXPLAIN_MODE=auto`).
- No labelled real-phone test set was available. Numbers above were measured
  locally; re-run the scripts on your own data before making field claims.

## Run locally

```powershell
cd D:\intership\AI-food
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

cd backend
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

The default model directory resolves to `../models/weights`, so no environment
variables are required for a local run. From the repository root instead use
`backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --port 8000`.

Open http://127.0.0.1:8000/docs.

`GET /health` reports whether the models loaded. If Stage 2 is missing, the API
starts in degraded mode and `/api/predict` returns HTTP 503 `model_unavailable`
instead of inventing a result.

## Error envelope

All predictable failures return:

```json
{
  "code": "image_too_blurry",
  "message": "The photo is too blurry. Hold the phone steady...",
  "message_hi": "फोटो बहुत धुंधली है...",
  "retryable": true,
  "details": {"blur_score": 7.2}
}
```

Codes: `file_too_large`, `unsupported_file`, `invalid_image`, `image_too_dark`,
`image_too_bright`, `image_too_blurry`, `no_food_detected`, `low_confidence`,
`model_unavailable`.

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
```

The API test uses the sample images in `frontend/public/samples/`. It checks the
contract and error paths, **not** model accuracy.

## Security notes

- `JWT_SECRET` has a development default. Set a real secret in production.
- SQLite is intended for a single-process demo. Use Postgres before scaling.
- CORS defaults to localhost:3000. Set `CORS_ORIGINS` for other hosts.
- Uploaded images are stored for signed-in scans under `backend/static/scans`.
