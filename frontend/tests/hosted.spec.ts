import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import sharp from "sharp";

const ref = process.env.NUTRILENS_DEV_REF;
test.skip(!ref, "Requires an explicitly selected development project");
function configuration() {
  const app = parseEnv(readFileSync(".env.local", "utf8"));
  const dev = parseEnv(readFileSync("../.env.supabase-dev", "utf8"));
  if (
    !ref ||
    !/^[a-z]{20}$/.test(ref) ||
    dev.SUPABASE_PROJECT_REF !== ref ||
    app.NEXT_PUBLIC_SUPABASE_URL !== "https://" + ref + ".supabase.co" ||
    !app.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")
  )
    throw Error("Refusing to run against a different project");
  const project = app.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = app.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const connect = (key = publishableKey) =>
    createClient(project, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  return { app, connect, project };
}

function identity() {
  return {
    email: "nutrilens-" + randomUUID() + "@example.com",
    password: randomUUID() + "Z7!",
  };
}

async function login(
  page: Page,
  creds: ReturnType<typeof identity>,
  project: string,
) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(creds.email);
  await page.getByLabel("Password", { exact: true }).fill(creds.password);
  // Never submit test credentials to a stale frontend build targeting another project.
  await page.route("**/auth/v1/token**", (route) =>
    new URL(route.request().url()).origin === project
      ? route.continue()
      : route.abort(),
  );
  const response = page.waitForResponse(
    (r) =>
      r.url().startsWith(project + "/auth/v1/token?") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  return (await response).status();
}

test("hosted login rejects an unknown synthetic user and anonymous data access", async ({
  page,
}) => {
  const { project, connect } = configuration();
  expect(await login(page, identity(), project)).toBe(400);
  await expect(
    page.getByRole("alert").filter({ hasText: /invalid login credentials/i }),
  ).toBeVisible();
  await page.goto("/family");
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/account")).status()).toBe(401);
  const anonymous = connect();
  for (const table of [
    "profiles",
    "meal_logs",
    "food_scans",
    "hydration_logs",
  ]) {
    const response = await anonymous.from(table).select("id").limit(1);
    expect([401, 403]).toContain(response.status);
    expect(response.data).toBeNull();
  }
  const buckets = await anonymous.storage.listBuckets();
  expect(buckets.error).toBeNull();
  expect(buckets.data).toEqual([]);
  const image = await sharp({
    create: { width: 16, height: 16, channels: 3, background: "#245C3B" },
  })
    .jpeg()
    .toBuffer();
  const upload = await anonymous.storage
    .from("food-scans")
    .upload(randomUUID() + "/" + randomUUID() + ".jpg", image, {
      contentType: "image/jpeg",
    });
  expect(upload.error?.message).toMatch(
    /policy|not authorized|permission|unauthorized/i,
  );
});

test("disposable accounts persist a diary and photo and isolate other users", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  test.skip(
    process.env.NUTRILENS_TEST_AUTH !== "disposable",
    "Opt in to creating development fixtures",
  );
  const { app, connect, project } = configuration();
  if (!app.SUPABASE_SECRET_KEY?.startsWith("sb_secret_"))
    throw Error("Set the project server key first");
  const admin = connect(app.SUPABASE_SECRET_KEY);
  // Admin is used only for provisioning. No email or SMS goes out.
  async function account() {
    const creds = identity();
    const created = await admin.auth.admin.createUser({
      ...creds,
      email_confirm: true,
    });
    if (created.error || !created.data.user)
      throw Error("Could not provision a disposable development user");
    const id = created.data.user.id;
    const db = connect();
    expect((await db.auth.signInWithPassword(creds)).error).toBeNull();
    expect((await db.auth.getUser()).data.user?.id).toBe(id);
    expect(
      (
        await db
          .from("profiles")
          .insert({ id, name: "NutriLens QA", age_group: "adult" })
      ).error,
    ).toBeNull();
    return { creds, id, db };
  }
  const owner = await account();
  const other = await account();
  const { db, id } = owner;
  expect(await login(page, owner.creds, project)).toBe(200);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/hydration");
  await page.getByText("+ 250 ml").click();
  const glass = page.getByRole("heading", { name: "250 ml", exact: true });
  await expect(glass).toBeVisible();
  await page.reload();
  await expect(glass).toBeVisible();
  const water = await db.from("hydration_logs").select("ml").single();
  expect(water.data?.ml).toBe(250);
  const image = await sharp({
    create: { width: 50, height: 40, channels: 3, background: "#245C3B" },
  })
    .jpeg()
    .withMetadata()
    .toBuffer();
  const upload = (data: Buffer) =>
    page.request.post("/api/photo?bucket=food-scans", {
      headers: { Origin: baseURL!, "Content-Type": "image/jpeg" },
      data,
    });
  expect((await upload(image)).status()).toBe(403);
  expect(
    (await db.from("user_preferences").insert({ retain_images: true })).error,
  ).toBeNull();
  expect((await upload(Buffer.from("wrong type"))).status()).toBe(415);
  const reply = await upload(image);
  expect(reply.status()).toBe(200);
  const { path } = await reply.json();
  expect(path.startsWith(id + "/")).toBe(true);
  const items = [
    { name: "Dal", grams: 100 },
    { name: "Rice", grams: 85 },
  ];
  expect(
    (
      await db
        .from("food_scans")
        .insert({ title: "QA", details: { items, photo: path } })
    ).error,
  ).toBeNull();
  const meal = await db
    .from("meal_logs")
    .insert({ title: "Lunch", details: { items } })
    .select("id")
    .single();
  expect(meal.error).toBeNull();
  items[1].grams = 110;
  expect(
    (
      await db
        .from("meal_logs")
        .update({ details: { items } })
        .eq("id", meal.data!.id)
    ).error,
  ).toBeNull();
  expect(
    (await db.from("meal_items").select("name,grams").order("position")).data,
  ).toEqual(items);
  expect(
    (await db.from("scan_items").select("grams").eq("position", 2).single())
      .data?.grams,
  ).toBe(85);
  const fresh = connect();
  expect((await fresh.auth.signInWithPassword(owner.creds)).error).toBeNull();
  expect(
    (await fresh.from("food_scans").select("details").single()).data?.details
      .photo,
  ).toBe(path);
  const signed = await fresh.storage
    .from("food-scans")
    .createSignedUrl(path, 90);
  expect(signed.error).toBeNull();
  const file = await fetch(signed.data!.signedUrl);
  expect(file.status).toBe(200);
  const meta = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
  expect(meta.format).toBe("jpeg");
  expect(meta.exif).toBeUndefined();
  for (const table of [
    "profiles",
    "hydration_logs",
    "meal_logs",
    "food_scans",
    "scan_items",
    "meal_items",
  ]) {
    const result = await other.db
      .from(table)
      .select("id")
      .eq(table === "profiles" ? "id" : "owner_id", id);
    expect(result.error).toBeNull();
    expect(result.data).toEqual([]);
  }
  expect(
    (await other.db.storage.from("food-scans").createSignedUrl(path, 90)).error,
  ).toBeTruthy();
  expect(
    (await other.db.storage.from("food-scans").download(path)).error,
  ).toBeTruthy();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/family");
  await expect(page).toHaveURL(/\/login$/);
  await Promise.all(
    [fresh, db, other.db].map((client) =>
      client.auth.signOut({ scope: "local" }),
    ),
  );
});
