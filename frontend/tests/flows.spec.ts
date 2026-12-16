import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
for (const width of [390, 820, 1440])
  test("navigation and viewport " + width, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: testInfo.outputPath("home.png") });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Understand",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.keyboard.press("Tab");
    await expect(page.getByText("Skip to content")).toBeFocused();
    await page.getByRole("link", { name: "Scan food", exact: true }).click();
    await expect(page.getByText("Upload photo")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath("scan.png") });
  });
test("accessibility home and scanner", async ({ page }) => {
  for (const path of ["/", "/scan"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      result.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 3).map((n) => n.target),
      ]),
    ).toEqual([]);
  }
});
test("expired OAuth state offers a clean retry without granting access", async ({
  page,
  request,
}) => {
  const query =
    "?error_code=bad_oauth_state&error_description=untrusted&code=unused";
  const res = await request.get("/auth/callback" + query, { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers()["cache-control"]).toContain("no-store");
  await page.goto("/" + query);
  await expect(page).toHaveURL(/\/login\?error=oauth-state$/);
  await expect(
    page.getByText("This sign-in link expired. Start again below."),
  ).toBeVisible();
  await expect(page.getByText("Continue to dashboard")).toHaveCount(0);
  await page.goto("/family");
  await expect(page).toHaveURL(/\/login$/);
});
test("route protection and malformed request boundaries", async ({
  request,
}) => {
  for (const path of ["/admin", "/family", "/onboarding"]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.status()).toBe(307);
  }
  expect((await request.get("/api/account")).status()).toBe(401);
  expect(
    (
      await request.delete("/api/account", {
        headers: { origin: "https://example.org" },
      })
    ).status(),
  ).toBe(403);
  expect((await request.get("/api/barcode?code=abc")).status()).toBe(400);
  expect(
    (
      await request.post("/api/analyze?mode=meal&provider=local", {
        headers: {
          origin: "http://127.0.0.1:3198",
          "content-type": "image/jpeg",
        },
        data: Buffer.from("bad"),
      })
    ).status(),
  ).toBe(415);
});
test("real produce upload, occlusion, history and deletion", async ({
  page,
}) => {
  await page.goto("/freshness");
  await page.getByLabel("I photographed").selectOption("apple");
  await page
    .locator("input[type=file]")
    .setInputFiles("public/samples/fresh_apple.jpg");
  await page.getByRole("button", { name: "Analyze photo" }).click();
  await expect(page.getByText(/Model confidence/)).toBeVisible({
    timeout: 30000,
  });
  await page.getByText("Show occlusion heatmap").click();
  await expect(page.getByAltText("Model explanation")).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByText("Save to scan history", { exact: false }).click();
  await expect(page.getByText("Inspection", { exact: true })).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByLabel("Delete Inspection").click();
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
});
test("manual review, meal edits, hydration persistence through client navigation", async ({
  page,
}) => {
  await page.goto("/explore");
  await page.getByRole("button", { name: "Review meal" }).click();
  await expect(
    page.getByRole("heading", { name: "Review meal" }),
  ).toBeVisible();
  await page.getByLabel("Serving (g)").fill("125");
  await expect(page.getByLabel("Serving (g)")).toHaveValue("125");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Log meal" }).click();
  await expect(page.getByText("Cooked rice · 125 g")).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Serving (g)").fill("90");
  await page.getByRole("checkbox").check();
  await page.getByText("Update meal").click();
  await expect(page.getByText("Cooked rice · 90 g")).toBeVisible();
  await page.getByRole("link", { name: "Hydration" }).click();
  await page.getByText("+ 250 ml").click();
  await page.getByText("Edit", { exact: true }).click();
  await page.getByLabel("Millilitres").fill("300");
  await page.getByRole("button", { name: "Update" }).click();
  await expect(page.getByRole("heading", { name: "300 ml" })).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "300 ml" })).toBeVisible();
});
test("all public and guest views render", async ({ page }) => {
  const exceptions: string[] = [];
  page.on("pageerror", (e) => exceptions.push(e.message));
  for (const route of [
    "dashboard",
    "login",
    "signup",
    "verify",
    "recover",
    "scan",
    "explore",
    "freshness",
    "results",
    "label",
    "barcode",
    "diary",
    "planner",
    "saved",
    "history",
    "hydration",
    "insights",
    "progress",
    "settings",
    "privacy",
    "about",
    "help",
  ]) {
    const response = await page.goto("/" + route);
    expect(response?.status(), route).toBe(200);
    await expect(page.locator("main").first()).toBeVisible();
  }
  expect(exceptions).toEqual([]);
});
test("Indian recipe, prepared yield and grocery list", async ({ page }) => {
  await page.goto("/explore");
  await page.getByRole("searchbox").fill("Lassi");
  await page.getByRole("button", { name: /Lassi.*Recipe needed/ }).click();
  await page.getByText("Build Lassi recipe").click();
  await expect(
    page.getByRole("heading", { name: "Review meal" }),
  ).toBeVisible();
  const weights = page.getByLabel("Serving (g)");
  await expect(weights).toHaveCount(3);
  for (const [i, n] of ["150", "60", "5"].entries())
    await weights.nth(i).fill(n);
  await page.getByLabel("Finished recipe weight (g)").fill("215");
  await page.getByRole("checkbox").check();
  await page.getByText("Save recipe", { exact: true }).click();
  await page.getByText("Serve recipe").click();
  await expect(page.getByLabel("Serving (g)")).toHaveValue("215");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Add to planner" }).click();
  await expect(page.getByLabel("Lassi · 215 g")).toBeVisible();
});
test("Kannada scanner, Hindi camera controls, dark theme and responsive review", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/scan");
  await page.getByRole("combobox", { name: "Language" }).selectOption("kn");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ಆಹಾರ");
  await page.getByRole("combobox", { name: "ಭಾಷೆ" }).selectOption("hi");
  await page.getByRole("button", { name: "कैमरा", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.goto("/results");
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("meal detection shows editable regions without applying produce freshness", async ({
  page,
}) => {
  await page.goto("/scan");
  await page
    .locator("input[type=file]")
    .setInputFiles("public/samples/fresh_apple.jpg");
  await page.getByRole("button", { name: "Analyze photo" }).click();
  await expect(
    page.getByRole("heading", { name: "Review meal" }),
  ).toBeVisible();
  await expect(page.getByText(/Recognition ·/).first()).toBeVisible();
  await expect(page.getByText(/Model confidence/)).toHaveCount(0);
  await page.getByText("Correct food", { exact: true }).first().click();
  const region = page
    .locator("section")
    .filter({ hasText: "Correct food" })
    .first();
  await region.getByRole("searchbox").fill("apple");
  await region
    .getByRole("button", { name: /Apple.*USDA/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "1. Apple" })).toBeVisible();
});
