import { test, expect } from "@playwright/test";
// Run only with an explicitly selected local or disposable Supabase test instance.
const active = process.env.NUTRILENS_TEST_AUTH === "disposable";
test("email, persistent session, sign-out and protected routes", async ({
  page,
}) => {
  test.skip(
    !active || !process.env.TEST_EMAIL || !process.env.TEST_PASSWORD,
    "A disposable verified account is required",
  );
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.TEST_EMAIL!);
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.reload();
  await page.goto("/family");
  await expect(page).toHaveURL(/family/);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/family");
  await expect(page).toHaveURL(/login/);
});
test("Google PKCE starts the configured provider", async ({ page }) => {
  test.skip(
    !active || process.env.TEST_GOOGLE !== "enabled",
    "Test Google client required",
  );
  await page.goto("/login");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\//);
});
test("phone OTP with a Supabase test number", async ({ page }) => {
  test.skip(
    !active || !process.env.TEST_PHONE || !process.env.TEST_OTP,
    "Requires a Supabase test number and test OTP",
  );
  await page.goto("/login");
  await page.getByRole("button", { name: "Use phone OTP" }).click();
  await page.getByLabel("Mobile number").fill(process.env.TEST_PHONE!);
  await page.getByRole("button", { name: "Send OTP" }).click();
  await expect(
    page.getByRole("button", { name: /Resend code/ }),
  ).toBeDisabled();
  await page.getByLabel("One-time code").fill(process.env.TEST_OTP!);
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page).toHaveURL(/dashboard/);
});
