# Running and releasing NutriLens

## Public Vercel deployment

The web project is `nutrilens-ai-tinexit` (Next.js, frontend directory). The scanner is `nutrilens-inference-tinexit` (FastAPI, backend directory, Python 3.13). These are direct source deployments. A Git commit alone does not update either site. Use the same high-entropy production INFERENCE_SECRET on both servers. Never use a public variable for it. The web server needs APP_ORIGIN set to its canonical HTTPS origin and AI_INFERENCE_URL to the scanner origin. Keep photo storage opt-in. SUPABASE_SECRET_KEY belongs only on the web server.

The public app shares the Supabase project originally named nutrilens-dev. Do not run disposable fixtures or initial migrations on it. Use a separate empty project for future test runs. Preserve the production site URL and both public callback entries when changing provider settings. The local provisioning script intentionally rejects a production site URL.

On Vercel, the scanner loads checksum-verified model files into temporary storage on cold starts. Outbound access to the model hosts is required. The first request can take longer. For offline deployment supply the models in advance. The auxiliary checks use [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) for face presence and [MobileNetV2](https://github.com/onnx/models/tree/main/validated/vision/classification/mobilenet) for broad ImageNet categories. Preserve their licenses when redistributing the weights. No face identity matching is performed. The thresholds are heuristics. Photos of unfamiliar dishes can be rejected and some non-food objects can pass. Fruit category confidence does not identify a variety. Inspect results and correct the food and portion before logging.

## Local environments and secrets

Use [the quick start](../README.md) first. The only locally generated credential is a random shared inference secret. Keep both local files out of Git, logs, issue descriptions, screenshots and container layers. Rotate by replacing both values together and restarting both services. Use different secrets in each deployment. The server does not load a dotenv file without the uvicorn --env-file argument. Install python-dotenv if your uvicorn environment does not include it.

|Setting|Location|Purpose|
|---|---|---|
|NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|Next build and runtime|Project URL and publishable Data API key|
|NEXT_PUBLIC_GOOGLE_ENABLED, NEXT_PUBLIC_PHONE_ENABLED|Next build|Show the respective configured provider when true|
|NEXT_PUBLIC_VISION_ENABLED|Next build|Expose opt-in external recognition to authenticated users|
|SUPABASE_SECRET_KEY|Next server only|Admin counts, deletion and validated uploads. Use the secret key issued by Supabase.|
|APP_ORIGIN|Next server|Canonical scheme and host including port, no trailing slash. Each preview needs its own allowed origin.|
|AI_INFERENCE_URL|Next server|Full inference origin without trailing slash|
|INFERENCE_SECRET|Next and FastAPI servers|Random high entropy bearer secret|
|VISION_URL, VISION_MODEL, VISION_KEY|FastAPI only|Optional HTTPS multimodal endpoint, compatible model and secret|
|EXPLAIN_MODE, ONNX_THREADS|FastAPI|Choose occlusion, auto or none. Size threads for your CPU quota.|

The offline USDA subset and barcode endpoint require no user nutrition API key. No fake sign-in or hosted sample project is provided. Restart Next after changing any public environment variable. In production rebuild. A custom Supabase domain needs an explicit connect-src and img-src entry in frontend/next.config.js.

## Supabase staging

For an initialized NutriLens development project, use [provider configuration and hosted checks](SUPABASE-DEV.md). Only apply missing migrations. Never replay the initial schema on a provisioned project.

1. Select an empty development project with a separate backup and recovery plan. Inspect existing public tables, bucket names, roles and policies first. These SQL scripts target an empty schema. Do not run them over a production or legacy database. The Supabase CLI and Docker were unavailable on the authoring host. Use the SQL Editor on the disposable target after review or a separately reviewed migration workflow.
2. Run [schema](../supabase/migrations/20261216173443_wellness.sql), [storage](../supabase/migrations/20261216173451_storage.sql) and [access policies](../supabase/migrations/20261216174054_distinct_access_policies.sql) in timestamp order. Run [seed](../supabase/seed.sql) once. Confirm all 23 application tables have RLS, anonymous access is denied and four private buckets exist. Check Supabase Security and Performance Advisors before any release. The local test creates stand-ins for auth.uid and storage.foldername only in memory. Never install those stand-ins in Supabase.
3. Configure the public API URL and publishable key in the frontend environment. Put the separate secret in server-only settings. The SDK uses [Supabase SSR cookie clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client). The proxy validates users with getUser. Authorization is checked again in sensitive routes and in database policies. Avoid caching responses that carry session cookies.
4. Disable anonymous sign-ins. Enable email/password, require address verification, configure SMTP, set a strong password policy and enable leaked-password checks where available. Set Site URL to the exact web origin. Add web redirect URLs ending in /auth/callback and /auth/callback?flow=reset, including the local URLs for development only. Use the default confirmation URL in verification and password reset templates for this PKCE flow. Open links in the requesting browser. Old or cross-device codes require a new link.
5. In Google Cloud create a web OAuth client and configure its consent screen and test users. Add the Next origin to JavaScript origins and the **Supabase** callback shown in the provider dashboard to authorized redirect URIs, normally https://PROJECT.supabase.co/auth/v1/callback. Configure the ID and secret in Supabase, enable Google and set the public Google flag to true. Enable manual identity linking only if you intend to support it. Test sign-in, sign-up, cancellation and linking while signed in. [Google OAuth guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
6. In Auth, enable phone and configure a real supported SMS provider such as Twilio, verify sender and delivery permissions for target countries, and configure the SMS template and OTP expiry. Set an appropriate resend interval and server-side [rate limits](https://supabase.com/docs/guides/auth/rate-limits), plus spending alerts. Set the phone flag to true. Test with a reserved development number and code before sending SMS. Numbers use international format. The form starts at +91, accepts other codes and waits 60 seconds for resend. A UI countdown does not replace [Auth throttling](https://supabase.com/docs/guides/auth/phone-login). CAPTCHA needs an additional client token integration before enabling it.
7. Set admin roles exclusively through trusted Supabase admin tooling using app_metadata.role equal to admin. Regular accounts cannot self-assign it through profile edits. /admin shows counts only and logs access. Check rejection with a normal session. Use short JWT lifetimes, especially where session revocation latency matters.
8. Verify isolation with two real disposable users. Test upload signature validation, signed URL expiration, cross-user read and deletion denial, profile deletion, export and account erasure. The storage service **must** see the same project as Auth. Do not reuse a production identity in destructive tests.

## Data integrity and privacy

An adult account owns one profile and can manage additional family profiles. Child and teenage profiles require guardian confirmation. This is self-attestation. It does not verify real age, identity or legal guardianship. Review any applicable age, privacy and retention requirements before public release. Member grants in PostgreSQL expose read-only selected family data to an authorized member. Cross-household invitation and membership management screens are not included. Guardians can manage their own family from one account.

Data API writes are subject to RLS. Meal, recipe and inspection insertions update normalized child snapshots transactionally. Stored JSON preserves original serving and source information. Household measurements require measured grams. Optional reminders run only while the app is open. User-facing summary data is synchronized on refetch and local tab changes. The install manifest does not cache private responses. Avoid local-storage persistence of user sessions or health data. Only display choices are stored there.

Images remain transient unless the user enables retention and explicitly saves a scan. JPEGs are re-encoded server-side before private storage. Signed URLs for history last 90 seconds. Disable retention to stop future storage. Use Remove stored images to purge existing images. A record may still refer to a removed photo. Text history and image deletion have separate controls. Data export returns JSON and image references. Account deletion removes stored objects before revoking sessions and deleting the Auth identity. Foreign keys cascade private rows and anonymize audit events. A partial failure can require signing in and retrying. Backup and provider log retention must be governed by your hosting settings.

Keep the local SQLite and static image directories out of deployments. For a separately authorized import, freeze writes, create and verify encrypted backups, inventory consent and identity mappings, test conversion against a staging copy, require re-verification, compare owner and row counts, and restore-test before cutover. Never import JWTs, legacy credentials, default secrets or unreviewed photos.

## Data sources and model release

* [USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets/) SR Legacy, April 2018. Obtain [the CSV archive](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip). Run `python scripts/catalog.py PATH_TO_ZIP` from the root to regenerate the curated frontend subset and normalized seed. Review changes before applying them. Names are simplified. The source description and FDC ID are preserved.
* The old IFCT-style estimates are separate and unverified at record level. No full IFCT dataset is bundled. Verify values and redistribution permissions with ICMR-NIN before replacing the curated subset or using it commercially. Recipe starters supply suggestions only, with no inferred weight or allergen status.
* [Open Food Facts API](https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/products/get-product-by-code/) provides packaged-food data under ODbL. Keep attribution and a descriptive User-Agent. Review database licensing before redistribution or publishing combined data. No product photos are copied. Check actual grams versus volume and use the package to confirm product data.
* Review model and training data rights, including [Ultralytics licensing](https://www.ultralytics.com/license). See [model limitations](../backend/README.md). Use a held-out representative phone set before publishing accuracy claims. The optional vision service should be contracted to avoid secondary training and unnecessary retention. No training pipeline consumes user images here.

## Container and Vercel

Build from the repository root. The inference image copies only runtime Python modules, the two active ONNX files and their metadata. Docker is required for these commands.

```powershell
docker build -f backend/Dockerfile -t nutrilens-inference .
docker run --rm --env-file backend/.env -p 127.0.0.1:8000:8000 nutrilens-inference
```

Use a private CPU container service with HTTPS ingress, port 8000, one worker per replica, health checks against /health, request size limits, and no public upload directory or shared volumes. Start with 2 vCPU and 2 GiB RAM and load-test before choosing limits. Restrict ingress to the Next server if supported. Ensure TLS protects service credentials. Avoid logging bodies, signed URLs, phone numbers and tokens. Set an edge rate limit for public endpoints and quota limits for external inference. Next route counters are process-local and are not a fleet-wide abuse defense.

Set the Vercel root to frontend, Next.js preset, Node 24, npm ci and npm run build. [Vercel function limits](https://vercel.com/docs/functions/limitations) are why photos are compressed below 4 MB and native models run separately. Use isolated secrets and exact callback URLs per environment. Review automatic Git preview and production deployment settings **before pushing**. No deployment or Git push is part of this setup. Protect preview access and require release approval. Verify staging health, auth, a real scan, sign-out, data controls and rollback before promoting. Keep the previous compatible application deployment and database backup available.

## Testing connected services

The default suite runs without cloud credentials. For a separate staging build with the public Supabase environment configured, set NUTRILENS_TEST_AUTH=disposable. Use TEST_EMAIL and TEST_PASSWORD for a verified throwaway user, TEST_GOOGLE=enabled for OAuth handoff, and TEST_PHONE plus TEST_OTP for a Supabase development test number only. Run `npm run e2e -- providers.spec.ts`. The Google check stops at provider handoff. Complete consent and callback manually using a staging account. No automated account-erasure request is sent to a hosted service. Test deletion only with explicit approval and disposable identities.
