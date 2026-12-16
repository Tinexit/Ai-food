# NutriLens AI inference service

Run from the repository root following the main README. The production ASGI entry point is main:app in backend. One worker loads both ONNX sessions at startup. The original research scripts still use FoodInspectionPipeline. Production requests use recognition.py. They do not call its historical verdict, nutrition scoring or fallback guesses.

## Endpoints

|Request|Purpose|
|---|---|
|GET /health|Version, readiness per model, explainer, defect and external-provider availability|
|GET /docs|Interactive OpenAPI reference on the internal service|
|POST /api/predict|Authorization Bearer INFERENCE_SECRET and multipart field file. Queries below.|

Accepted types are JPEG, PNG and WebP. The decoder checks the signature and pixel count and applies EXIF rotation. Maximums are 4,000,000 bytes and 16 megapixels. Set an ingress body limit before multipart parsing. No upload directories, SQLite writes or user authentication endpoints are mounted.

|Query|Effect|
|---|---|
|mode=meal&provider=local|YOLOv8n-seg at 320 px, independent suggestions for rice, egg, tomato, vegetable, roti and dal. No freshness judgment.|
|mode=freshness&produce=apple|EfficientNetV2-S binary at 224 px. The caller supplies a single raw apple, banana or orange. The name is a user assertion.|
|mode=meal&provider=vision|Optional JSON-capable multimodal provider. Normalized boxes converted to pixels.|
|mode=label&provider=vision|Optional transcription limited to explicitly printed per-100-gram fields. Confirm the label manually.|

Success includes version, model, width, height, quality and items. Each detection has a name, an image-space polygon and optional classifier alternatives. Local confidence is the detector score. Polygons approximate mask hulls and fall back to boxes. External suggestions can include grams where evidence of scale exists. No default weight comes from the detector. Label results use label.per100. Freshness supplies a separate freshConfidence, a status of clear, spoilage or uncertain, plus optional heat, method and candidate defect boxes. Clear only means no visible spoilage was detected. [FDA food safety guide](https://www.fda.gov/media/90663/download).

Errors use HTTP status and code/message for handled failures. Schema validation can return FastAPI's 422 detail. Handle 401 for service authentication, 413/415 for files, 422 for quality and absent detections, 429 for busy and 503 for unavailability. The Next.js proxy cancels at 35 seconds. In-flight ONNX work can finish after a browser cancellation. A lock keeps Torch hook state private to a single inference. Scale workers by adding containers and testing memory use.

## Model boundaries

* Stage 1 Rasoi validation mask mAP50 was 0.3059. Rice scored 0 and dal 0.0028. Do not use this model to assert complete plate contents. See [segmentation report](../models/reports/stage1_seg_report.md).
* Stage 2 validation accuracy was 96.34% over 820 isolated crops. Temperature 0.53 was fitted to that validation split. The legacy end-to-end check got the first item right on 14/24 bundled images. Neither is a phone benchmark. See [model metadata](../models/weights/model_metadata.json) and [spot checks](../models/reports/sample_spot_check_none.json).
* EXPLAIN_MODE=occlusion hides a 4 by 4 grid of patches and measures confidence changes. EXPLAIN_MODE=auto uses true Grad-CAM only with compatible torch, torchvision and the matching stage2_freshness_best.pt. Install requirements-explain.txt for that path. EXPLAIN_MODE=none disables maps. Heatmaps describe influence, not defects. Keep the matched weights and metadata together.
* To enable separate defect boxes, validate an export of the original one-class defect detector as models/weights/defect.onnx with Ultralytics class-name metadata and raw xywh output, no integrated NMS. Mount it separately. The .pt research checkpoint alone is insufficient. No defect model is in the default image.
* VisionProvider expects a full HTTPS Chat Completions endpoint, a key and a model accepting image_url data URIs and JSON objects. Meal responses require items with name and normalized [left,top,right,bottom], optional grams and alternatives. Label responses require name and per100. No external fallback happens silently. Use a provider with appropriate retention and training controls.

## Next.js API

|Method and path|Contract|
|---|---|
|POST /api/analyze|Same query names, raw JPEG, same-origin. Local inference is available to guests. External mode requires a valid Supabase user and build flag.|
|GET /api/barcode?code=…|8, 12, 13 or 14 digits. Open Food Facts lookup. Returns a source-labelled food or an error.|
|POST /api/photo?bucket=food-scans|Signed-in user with retention enabled. JPEG under 4 MB. Re-encode and upload to a private owner path. Also accepts avatars, analysis-overlays and nutrition-labels.|
|GET /api/account|Authenticated JSON attachment with the owner's records. Image references only.|
|DELETE /api/account|Same origin, authenticated, x-nutrilens-action of photos or erase. Account deletion requires recent sign-in.|
|GET /auth/callback|Exchanges PKCE code and routes to a fixed internal destination.|

Nutrient records use grams per 100 g except energy in kcal, calcium/iron/magnesium/potassium/sodium/zinc/C/E in mg, and A as RAE, B12, D, K and folate in µg. The diary scales each record by measured grams divided by 100. Any missing contributor makes that nutrient total unavailable. Recipe estimates sum supplied ingredients and divide by final weighed yield. Cooking losses and absorbed oil require manual correction. The optional adult screening uses [FDA Daily Values and 20% guidance](https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels) for sodium, added sugars and saturated fat. It is a US label comparison, not an Indian clinical threshold. Personal adult targets are entered explicitly. [USDA DRI reference calculator](https://www.nal.usda.gov/human-nutrition-and-food-safety/dri-calculator).
