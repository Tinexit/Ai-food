# Supabase development checks

Use a separate empty project named `nutrilens-dev`. Follow [the migration order](OPERATIONS.md#supabase-staging) for a new database. Existing installations should compare the version column in Supabase migration history with the filenames under `supabase/migrations`. Apply only missing versions after review. The seed is separate from migration history.

## Local files

Use Node 24 or later. Keep secrets out of Git, the browser, screenshots, messages, CI logs and public variables. The development configuration command reads two ignored files. Preserve unrelated environment values.

- In `frontend/.env.local` set `NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `APP_ORIGIN=http://localhost:3000`. Use the project's publishable key. The two provider flags in `frontend/.env.example` start at false.
- For validated uploads and disposable test users only the Next server and the local test runner need `SUPABASE_SECRET_KEY` from the same project's API Keys page. Never put it in a public variable.
- At the repository root create `.env.supabase-dev` with the following fields. Set the reference to the same project. A reference alone is enough for status checks and for syncing flags after dashboard setup.

```dotenv
SUPABASE_PROJECT_REF=
SUPABASE_ACCESS_TOKEN=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_MESSAGING_SERVICE_SID=
```

## Auth setup

Use the [Google instructions](https://supabase.com/docs/guides/auth/social-login/auth-google) to create a Web application OAuth client and add a consenting test user in Google Cloud. The authorized JavaScript origin for this development app is `http://localhost:3000`. The Google redirect URI must exactly match the Supabase provider callback, normally `https://PROJECT_REF.supabase.co/auth/v1/callback`.

For [phone login](https://supabase.com/docs/guides/auth/phone-login), the automation supports Twilio Programmable Messaging. Configure an SMS-capable sender on the Messaging Service, delivery permissions for the destination and spending alerts. Twilio Verify uses different settings. Use the dashboard for other providers. Live SMS may incur charges.

Choose one configuration path.

1. **Dashboard.** In Authentication, set Site URL to `http://localhost:3000`. Allow both `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/callback?flow=reset`. Require email and phone verification. Configure Google and Phone directly in Providers. Keep their secrets in Supabase. Run `node scripts/supabase-dev.mjs --sync` from the repository root.
2. **Management API.** Set a temporary Supabase access token and the complete group of fields for each desired provider in the root file. The token needs permission to read the development project and update Auth configuration. Run `node scripts/supabase-dev.mjs --apply`. The command checks the project identity, preserves existing redirect entries, adds the two development callbacks, disables anonymous login, requires email confirmation and updates supplied provider groups through the [Auth configuration API](https://supabase.com/docs/reference/api/v1-update-auth-service-config). Twilio setup requires OTP verification, six digits, five-minute expiry, at least 60 seconds between sends and a project limit of at most five sends per hour. Revoke the temporary access token and clear the local provisioning secrets after setup.

Both commands synchronize the public provider flags with the hosted Auth settings. Rebuild and restart Next.js after changing public values. Restart the server after changing its secret. Use localhost consistently for the cookie-based callback. The settings check does not exercise provider sign-in.

## Verification

Run the following PowerShell commands from the repository root with the web app built. Set the project reference explicitly.

```powershell
node scripts/supabase-dev.mjs --status
Set-Location frontend
npm.cmd run database
$env:NUTRILENS_DEV_REF = 'PROJECT_REF'
npm.cmd run e2e -- hosted.spec.ts
```

This runs a local database suite and a live negative check using a randomized nonexistent identity. It checks sign-in rejection, route protection, Data API access and storage denial. The second hosted test is skipped unless explicitly enabled. No valid password, OTP or SMS is needed for these checks.

On an empty test project, run the whole [transactional RLS test](../supabase/tests/development_rls.sql) as one SQL batch before signing up users. It sets two UUID-only fixtures, uses the authenticated database role and transaction-local claims, then rolls back all writes. It exercises PostgreSQL permissions and triggers independently of the Auth server. Never run it on production. Check that user and application row counts are unchanged.

For an explicitly disposable project, with the matching server key configured and the same reference selected, run the following from `frontend`.

```powershell
$env:NUTRILENS_TEST_AUTH = 'disposable'
npm.cmd run e2e -- hosted.spec.ts
```

This provisions two email-confirmed QA identities through the Auth admin API without mailing anyone. It signs in through the Auth service and browser, checks session persistence, hydration, meal edits, scan history, uploaded JPEG metadata removal, a private signed download, cross-user denial and sign-out. It leaves the two accounts, their test rows and the test image in development for inspection. It does not exercise confirmation mail.

For a full Google test, use the local login page, complete consent with a test account, verify return to onboarding or the dashboard and reload a protected page. For a new phone number, start at **Sign up** and use the owner's own device to verify the delivered code. For existing phone accounts use **Sign in**. Confirm the resend delay and sign-out. Never store live OTPs in a test file. The optional provider checks described in [Operations](OPERATIONS.md#testing-connected-services) cover only Google handoff and a reserved test number.
