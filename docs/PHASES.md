# NutriLens AI 2.0 · delivery record

Local development branch nutrilens-v2, based on dd0922a. No remote schema changes, account creation, public deployment, legacy data import or model retraining. The product is runnable locally. Production release is pending configuration and validation.

|Phase|Delivered and key files|Verification performed|Limitations and configuration|
|---|---|---|---|
|1 · Audit|[Repository findings, ten-product comparison and sequence](AUDIT.md). Checked GitHub metadata and local reports against the runtime.|Original pytest suite passed 18 tests after allowing isolated temp directories.|Historical records describe different models. Existing user-edited reports, datasets and SQLite were left alone.|
|2 · Pixel Wellness|frontend/src/app layout, globals.css, home and route views, components/Shell, Pixel, public/valley.webp, Nori icons, fonts, manifest and lockfile.|Inspected Playwright images at 390, 820 and 1440 px. Production compilation passed.|Manifest only. No service worker caches private data. Physical iOS and Android installation were not tested.|
|3 · Identity and storage|supabase/migrations, seed.sql, src/proxy.ts, auth/callback, api/account, api/photo, Auth, Account, Workspace, server and client helpers. Removed custom JWT and SQLite runtime endpoints.|PGlite executed both migrations and seed. Two-user isolation, family grants, private object policies, transactional edits and deletion cascades passed. Anonymous route guard tested.|Supabase URL, keys, new staging schema, Google OAuth, SMTP and SMS provider still required. Hosted RLS, Storage, erasure, linking and session refresh need end-to-end testing. No live Advisors run.|
|4 · Recognition|backend/main.py, recognition.py, inference.py, config.py, image_utils.py, explain.py, Scanner, CameraModal, ProduceCrop, api/analyze.|Pytest exercised real ONNX models and occlusion. Local Torch smoke test produced a Grad-CAM image. A real photo passed through the running Next and Python services.|The six-class detector is weak on thalis and can split one item into many. Detection tests measure function, not accuracy. Raw fruit scope is user confirmed. Defect boxes require a separately validated ONNX export. Optional external model and physical camera capture are unverified.|
|5 · Nutrition|scripts/catalog.py, lib/foods.json, nutrition.ts, recipes.ts, components/Food and Barcode, api/barcode. 71 USDA entries, eight project estimates and 24 editable regional recipe starters.|Vitest checked scaling, unknowns, label units, label screening, age handling and dates. A live Open Food Facts lookup for 3017620422003 returned HTTP 200. Browser tests corrected a real detection.|No complete licensed IFCT database. Recipes require actual weights. Verify package units, allergens and dietary compatibility manually. No invented serving weights. Photo label reading needs the external vision provider.|
|6 · Tracking|Workspace, Journal, Dashboard, Account, admin page. Date diary, repeats, recipes, meal planning, grocery list, water, weekly data and consent controls.|Playwright exercised a temporary meal edit, water edit and revisit, inspection save and deletion, lassi ingredients and cooked weight through to the grocery list.|Guest entries clear on reload. Reminders require an open app. Cross-tab invalidation and refetch are used instead of a hosted Realtime subscription. Long histories need scale testing. No cross-account invitation UI. Guardian consent is self-attestation.|
|7 · Accessibility|lib/locale.ts, translations.ts, CameraModal, Shell, styles, GSAP scan, Motion onboarding and counters, Recharts, table alternatives.|Playwright switched Kannada and Hindi, opened and closed the camera dialog, enabled dark mode and checked a 360 px review view. Axe reported no violations for tested WCAG tags on home and meal scan.|Many secondary descriptions, forms and errors are still English. Full translation, manual screen-reader and physical device review remain. No WCAG certification.|
|8 · QA and security|backend/tests, frontend/tests, Playwright and ESLint configs, .gitignore, security headers and upload guards.|Final local results below. Browser QA caught a blocked data URL conversion and a navigation timing error. Both were fixed and retested.|Distributed abuse controls, real auth scenarios, security review of a configured deployment and load testing remain release gates.|
|9 · Operations|README, [API contract](../backend/README.md), [deployment guidance](OPERATIONS.md), .env examples, scripts/setup_local.py, Dockerfiles, .dockerignore and Vercel settings.|Local production build and start, /health, end-to-end inference and barcode smoke tests passed. Local secrets are ignored by Git.|Docker was not installed. Container build, cloud hosting, OAuth credentials, SMS and external vision were not configured or tested. Before a release review source and model licensing, privacy, backups and deletion behavior.|

## Final verification on this Windows checkout

|Check|Result|
|---|---|
|Python 3.13 backend pytest|19 passed. Starlette emitted a TestClient httpx deprecation warning.|
|Python package consistency|pip check passed|
|Frontend logic|6 Vitest tests passed|
|PostgreSQL integration|PGlite migration, seed and policy script passed|
|Browser integration|11 Playwright tests passed, 3 skipped for missing disposable email, Google and phone configurations|
|Lint and TypeScript|Passed|
|Next.js production build|Passed with Next 16.5.2 and React 19.3.1|
|Production npm dependency advisory query|0 known vulnerabilities reported at test time|

The development environment has an ignored local scanner key. The default mode is ONNX occlusion. Local servers use localhost:3000 and 127.0.0.1:8000. Re-run the quick start if they have stopped. Deployment commands and manual provider verification are documented in [operations](OPERATIONS.md).
