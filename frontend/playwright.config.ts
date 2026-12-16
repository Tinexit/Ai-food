import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
const secret = randomUUID();
const python =
  process.env.TEST_PYTHON ||
  (process.platform === "win32"
    ? "../backend/.venv/Scripts/python.exe"
    : "../backend/.venv/bin/python");
const baseURL = "http://127.0.0.1:3198";
const api = "http://127.0.0.1:8198";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 45000,
  expect: { timeout: 12000 },
  use: {
    baseURL,
    channel:
      process.env.PW_CHANNEL ||
      (process.platform === "win32" ? "chrome" : "chromium"),
    reducedMotion: "reduce",
  },
  webServer: [
    {
      command:
        '"' +
        python +
        '" -m uvicorn main:app --app-dir ../backend --port 8198 --host 127.0.0.1',
      url: api + "/health",
      env: { INFERENCE_SECRET: secret, EXPLAIN_MODE: "occlusion" },
      timeout: 90000,
    },
    {
      command: existsSync(".next/BUILD_ID")
        ? "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3198"
        : "node node_modules/next/dist/bin/next dev --webpack -H 127.0.0.1 -p 3198",
      url: baseURL,
      timeout: 150000,
      env: {
        AI_INFERENCE_URL: api,
        APP_ORIGIN: baseURL,
        INFERENCE_SECRET: secret,
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  ],
});
