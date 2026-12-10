# NutriLens AI (FoodSense AI)

A two-stage food inspection app: upload or capture a photo, get an honest
plate-level verdict, per-item freshness, a produce/type label, nutrition scaled
by portion, and age-aware FSSAI/WHO-style screening notes in English or Hindi.

**It does not guess silently.** Low confidence, blur, darkness, empty frames and
backend failures return explicit messages with a retry path. There is no demo
fallback that fabricates a result.

## Architecture

```text
Next.js 14 frontend (slate-950 + emerald, EN/HI, camera, mobile-first)
        |
        | POST /api/predict (multipart + JWT optional)
        v
FastAPI backend
  1. validate type/size, EXIF rotate, resize
  2. reject dark / overexposed / severely blurred / no-food photos
  3. Stage 1 YOLO segmentation -> per-item boxes + masks
  4. Stage 2 EfficientNetV2-S -> Fresh/Rotten + confidence (+ produce head)
  5. IFCT lookup via RapidFuzz (accept >= 80) with portion scaling
  6. age-aware Child / Adult / Elderly risk notes (FSSAI/WHO-style)
  7. optional Grad-CAM (torch) or labelled ONNX occlusion map
  8. persist scan for signed-in users
```

## Repository layout

```text
backend/                 FastAPI + ONNX Runtime + SQLite + JWT
  inference.py           two-stage pipeline, quality gates, bilingual payload
  main.py                routes, errors, startup, static uploads
  schemas.py             additive Pydantic contract
  tests/                 18 API/contract/nutrition/image/explainer tests
frontend/                Next.js 14 App Router
  src/app/page.tsx       idle | preview | analyzing | result | error state machine
  src/components/        UploadZone, CameraModal, ResultsDashboard, ...
  src/lib/               api.ts, image.ts, translations.ts
models/                  training / evaluation / export scripts + artifacts
  weights/               stage1_seg.onnx, stage2_freshness.onnx, metadata
  reports/               measured results, no invented numbers
datasets/                local data (14-produce sources are absent here)
```

## Quick start (Windows, two terminals)

### Backend

```powershell
cd D:\intership\AI-food
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

- Health: http://127.0.0.1:8000/health
- OpenAPI: http://127.0.0.1:8000/docs
- Models load once at startup from `../models/weights` by default.

### Frontend

```powershell
cd D:\intership\AI-food\frontend
npm install
npm run dev
```

Open http://localhost:3000. The default API base is `http://127.0.0.1:8000`.
Override with `NEXT_PUBLIC_BACKEND_URL` or `NEXT_PUBLIC_API_URL`.

Production build:

```powershell
npm run build
npm run start
```

`next start` prints a standalone-output warning because `next.config.js` sets
`output: "standalone"`; the server still starts. For container deployment use
the standalone server as described by Next.js.

## API

| Method | Path | Notes |
| :--- | :--- | :--- |
| `POST` | `/api/predict?lang=en&target_age_group=Adult` | multipart `file`; optional Bearer JWT |
| `GET` | `/health` | model load state, providers, version |
| `POST` | `/auth/signup` | email + password + age group / preference |
| `POST` | `/auth/login` | JSON or form, returns Bearer token |
| `GET` | `/auth/me` | current profile |
| `PUT` | `/auth/profile` | update age group / dietary preference |
| `GET` | `/api/scans?limit=20` | signed-in scan history |
| `DELETE` | `/api/scans/{id}` | delete own scan |

Predictions are additive to the older contract: root aliases such as
`food_name`, `is_fresh`, `confidence`, `gradcam_heatmap_base64` remain, and the
new explicit fields are added:

- `status`: `ok | uncertain | rejected`
- `plate_verdict`, `verdict_summary`, `message` (+ `_hi`)
- `items[]`: `label`, `label_hi`, per-item `quality_class`, `confidence`,
  `quality_score`, `quality_grade`, `bbox`, `mask_polygon`, nutrition, risks
- `nutrition`: IFCT values, `ifct_match_score`, portion-scaled values
- `health_risks`: FSSAI/WHO-style notes for the requested age group (+ Hindi);
  changing the age group re-runs prediction with that group's thresholds
- `image`: width, height, quality metrics
- `explanation_method`: `gradcam | occlusion | none`

Errors use one envelope:

```json
{
  "code": "image_too_blurry",
  "message": "The photo is too blurry...",
  "message_hi": "फोटो बहुत धुंधली है...",
  "retryable": true,
  "details": {"blur_score": 7.2}
}
```

Codes: `file_too_large`, `unsupported_file`, `invalid_image`, `image_too_dark`,
`image_too_bright`, `image_too_blurry`, `no_food_detected`, `low_confidence`,
`model_unavailable`, `unauthorized`, `not_found`, `rate_limited`.

## Honest model status

| Item | Value | Scope |
| :--- | :--- | :--- |
| Stage 1 | YOLOv8n-seg, 320 px, 6 classes | active demo artifact |
| Stage 2 | EfficientNetV2-S, 224 px, Fresh/Rotten | active demo artifact |
| Stage 2 validation | accuracy 96.34%, macro F1 96.34% | 820 isolated produce crops |
| Stage 2 calibration | ECE 6.61% → 1.64%, T = 0.53 | same validation split |
| Bundled demo spot check | first-item accuracy 58.3% | 24 demo images, full pipeline |
| Bundled Stage 2 only | forced 70.8%, coverage 91.7% | 24 demo images, TTA on |
| End-to-end latency | median 666 ms, p95 924 ms | CPU, 4 ONNX threads, no heatmap; repeats ~0.60–0.72 s median |
| Backend tests | 18 passed | API/contract/error/explainer paths |

These numbers are real outputs from the scripts in `models/reports/`. They are
**not** real-phone accuracy: the 96.34% is isolated-crop validation, and the
24 bundled images are a tiny demo set. Stage 1 currently mislabels small produce
(e.g. a single apple often becomes “Mixed vegetable”), so per-item names on
produce-only photos are approximate. Freshness is the stronger Stage 2 signal.

Heatmaps are honest by construction: `EXPLAIN_MODE=auto` uses real Grad-CAM only
when torch and the `.pt` checkpoint are installed; otherwise it returns no map.
`EXPLAIN_MODE=occlusion` returns a coarse ONNX occlusion map labelled
`explanation_method: "occlusion"`, never "Grad-CAM". On this machine occlusion
took ~1.6 s for one explained item on a 7-item photo versus ~0.5 s without a
map, so it is off by default.

Read `models/README.md` for the 14-produce pipeline, grouped splitting,
temperature scaling, real-photo evaluation and ONNX export.

## Frontend behaviour

- Drag-drop, file picker, and WebRTC camera with front/rear flip, framing guide
  and photo tips.
- Client-side validation, EXIF orientation, compression and preview before upload.
- Skeleton progress with honest stage labels; abortable requests.
- Explicit offline panel (`Backend is unreachable`) with retry.
- Quality rejections show the backend reason and a retake action.
- Results: plate verdict, item chips with confidence/grade, SVG masks, optional
  heatmap, portion slider, nutrition cards, age-risk panel, history.
- EN/HI switching is instant: the backend returns both languages in one
  response, so changing language does not re-run inference.
- Changing the age group marks the result as stale and offers “Re-analyze for
  Child/Adult/Elderly”.
- Camera needs HTTPS (or localhost) on phones; the modal explains permission,
  insecure-origin, no-camera, busy and timeout states.
- Dark slate-950/emerald theme, keyboard focus, ARIA labels, reduced-motion-safe
  transitions, mobile layout down to 360 px.

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
# 18 passed

cd ..\frontend
node node_modules\typescript\bin\tsc --noEmit
node node_modules\next\dist\bin\next build
```

## 10-scenario manual checklist

1. **Fresh sample** — choose “Fresh apple”, preview appears, Analyze → plate
   verdict, per-item chip, nutrition panel, no fake data.
2. **Rotten sample** — “Rotten banana” → rotten/caution messaging with discard
   guidance, not a green “safe” card.
3. **Hindi** — toggle हिन्दी on a result; every label, summary and alert is
   translated and the network tab shows **no new `/api/predict`** request.
4. **Age re-analysis** — change Adult → Child → Elderly; result is marked stale,
   “Re-analyze for …” appears, new request carries the selected age group and
   the alerts change.
5. **Backend offline** — stop uvicorn, analyze; explicit “Backend is
   unreachable” panel with Try again. No simulated result is shown.
6. **Corrupt image** — inject/rename a text file to `.jpg`; UI says the photo
   could not be read and offers another image.
7. **Oversized file** — upload >10 MB; clear size error, retry works.
8. **Bad photo quality** — dark or very blurred photo → backend quality error
   with a retake action; no low-confidence guess is presented as fact.
9. **Camera states** — open camera; permission-denied / no-camera / busy /
   8-second timeout each show a specific message with retry and close. Capture
   is disabled until the stream is live. On a phone use HTTPS for camera.
10. **History + auth** — sign up, run a scan, see it in Recent scans with image,
    age, verdict, energy; delete asks for confirmation; log out and back in;
    history still loads from the backend (or a clear Retry if offline).

Extra mobile check: 390 px viewport, no horizontal scroll; history table becomes
cards; camera modal fits the screen.

## Configuration

Backend (`backend/.env.example`; export variables, the app does not auto-load
`.env`):

- `MODELS_DIR`, `STAGE1_ONNX`, `STAGE2_ONNX`, `STAGE2_TORCH`, `METADATA_PATH`
- `ONNX_THREADS` (default 4), `ENABLE_TTA` (default false)
- `EXPLAIN_MODE=auto|occlusion|none`, `MAX_EXPLAINED_ITEMS`
- `UNCERTAIN_THRESHOLD`, `NO_FOOD_THRESHOLD`, blur/dark/bright gates
- `JWT_SECRET`, `JWT_EXPIRE_MINUTES`, `CORS_ORIGINS`, `PUBLIC_BASE_URL`
- `DB_PATH`, `STATIC_DIR`, `MAX_UPLOAD_BYTES`, `MAX_IMAGE_SIDE`

Frontend:

- `NEXT_PUBLIC_BACKEND_URL` or `NEXT_PUBLIC_API_URL` (default
  `http://127.0.0.1:8000`).

## Docker

```powershell
docker build -f backend/Dockerfile -t foodsense-api .
docker run --rm -p 8000:8000 `
  -e JWT_SECRET="replace-with-a-long-random-string" `
  -v "${PWD}/backend/data:/app/data" `
  -v "${PWD}/backend/static:/app/static" `
  foodsense-api
```

The image copies `models/weights/` and runs one uvicorn worker because the ONNX
sessions are loaded per process.

## Assumptions / not verified

- The full 14-produce datasets (`fruits-and-vegetables-quality`,
  `food-freshness-dataset`) are **not in this checkout**. The preparation script
  works (smoke-tested on 3 produce types) but the final 14-class training and
  export were not run.
- `torch` / `torchvision` / `ultralytics` are not installed in the backend venv,
  so training, real Grad-CAM and ONNX export scripts are syntax-checked only.
- No labelled real-phone test set exists. Use `models/evaluate_real_photos.py`
  and report only those measured numbers.
- Stage 1 is still the 320 px YOLOv8n-seg demo model; the 640 px YOLO11s-seg
  script is provided but the active artifact was not retrained here.
- SQLite and a single process are demo-grade. Use Postgres and a real secret
  before production.
- The frontend was browser-verified against the real backend for upload,
  result, EN/HI, age re-analysis, history/auth/delete, offline and invalid-file
  states. The WebRTC success path could not be tested in a headless browser
  without a camera; its error/timeout states were verified.
#   A i - f o o d  
 