# NutriLens AI 2.0

**Snap. Understand. Eat Better.**

A Next.js App Router food diary and a private FastAPI inference service. Start with a photo, a barcode or a manual search. Check each suggested item, enter actual weights and confirm before saving. The local plate model covers six labels. Use the separate produce inspector only on an isolated raw apple, banana or orange. A photo cannot establish food safety.

## Local setup

Use Node 24 or a compatible newer release, npm and Python 3.13. Run from the repository root in PowerShell. Skip environment creation when using an existing environment.

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-test.txt
python scripts/setup_local.py
Set-Location frontend
npm ci
```

The setup script initializes a new local-only shared secret and refuses to overwrite either environment file. This checkout has already been initialized. For existing environments, compare the two .env.example files. Keep INFERENCE_SECRET identical in both places.

Run the API from the root in one terminal.

```powershell
backend/.venv/Scripts/python.exe -m uvicorn main:app --app-dir backend --env-file backend/.env --host 127.0.0.1 --port 8000 --no-access-log
```

Start the site in another terminal.

```powershell
Set-Location frontend
npm run dev
```

Visit [localhost](http://localhost:3000). Keep this exact origin for writes. On Unix use backend/.venv/bin/python. The browser can scan, explore and keep a temporary diary without a login. Reloading or signing in clears guest entries. Never put provider secrets in a public environment variable.

For cloud persistence follow [provider and deployment setup](docs/OPERATIONS.md). No hosted project is changed by the setup script. The original SQLite store, model weights, datasets, reports, posters and paper are retained. The removed custom JWT endpoints are intentionally unavailable.

## How the pieces fit

```mermaid
flowchart LR
  Browser[Next.js and React] -->|PKCE and refreshed cookies| Auth[Supabase Auth]
  Browser -->|User session| DB[(PostgreSQL with RLS)]
  Browser -->|Compressed JPEG| API[Next.js server routes]
  API -->|Service credential| ML[FastAPI]
  ML --> Local[YOLO and EfficientNet ONNX]
  ML -->|Opt in| Vision[Optional vision provider]
  API -->|Validated image or deletion| Private[Supabase Storage]
  Browser -->|Short lived signature| Private
  API -->|Barcode only| OFF[Open Food Facts]
  USDA[USDA SR Legacy] --> Catalog[Generated catalogue and SQL seed]
  Catalog --> Browser
  Catalog --> DB
```

## Verification

```powershell
backend/.venv/Scripts/python.exe -m pytest backend/tests -p no:cacheprovider -q
Set-Location frontend
npm run lint
npm run typecheck
npm test
npm run database
npm run build
npm run e2e
```

Playwright uses the installed Chrome on Windows or Chromium otherwise. Install a matching browser if necessary. Set PW_CHANNEL or TEST_PYTHON to override. Browser tests start isolated loopback servers on 3198 and 8198. Build without public auth credentials for guest tests. PGlite runs migrations and seed in an ephemeral PostgreSQL database with minimal Auth and Storage schemas. See [phase report](docs/PHASES.md) for results and gaps.

## Further reading

* [Audit, comparison matrix and plan](docs/AUDIT.md)
* [Local, Supabase, Vercel and inference deployment](docs/OPERATIONS.md)
* [API and model contract](backend/README.md)
* [Research and training procedures](models/README.md)
* [Artwork provenance](docs/ART.md)
* [Research evaluations](models/reports)

The original academic materials document earlier experiments. Use this README and the current inference contract for v2. No claim of production approval, clinical validation or unrestricted model rights is implied.
