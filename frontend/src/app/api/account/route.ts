import { server, guard, problem, privileged } from "@/lib/server";
const buckets = [
  "food-scans",
  "avatars",
  "analysis-overlays",
  "nutrition-labels",
] as const;
async function handle(req: Request) {
  const blocked = guard(req, "account", 6);
  if (blocked) return blocked;
  const db = await server(),
    user = (await db?.auth.getUser())?.data.user;
  if (!user || !db) return problem("Please sign in again.", 401);
  const tables = [
    "profiles",
    "family_profiles",
    "family_memberships",
    "user_preferences",
    "consent_records",
    "meal_logs",
    "food_scans",
    "recipes",
    "meal_plans",
    "hydration_logs",
    "nutrition_goals",
    "saved_foods",
    "notifications",
    "user_feedback",
  ];
  if (req.method === "GET") {
    const result: Record<string, unknown> = {
      id: user.id,
      email: user.email,
      phone: user.phone,
    };
    for (const table of tables) {
      const rows: unknown[] = [];
      for (let i = 0; ; i += 500) {
        const { data, error } = await db
          .from(table)
          .select("*")
          .eq(table === "profiles" ? "id" : "owner_id", user.id)
          .order("id")
          .range(i, i + 499);
        if (error)
          return problem(
            "Export unavailable. Check the database connection.",
            503,
          );
        rows.push(...data);
        if (data.length < 500) break;
      }
      result[table] = rows;
    }
    return Response.json(result, {
      headers: {
        "Content-Disposition": 'attachment; filename="nutrilens.json"',
        "Cache-Control": "private,no-store",
      },
    });
  }
  const action = req.headers.get("x-nutrilens-action");
  if (!["erase", "photos"].includes(action || ""))
    return problem("Confirm the deletion first.");
  const admin = privileged();
  if (!admin)
    return problem(
      "Account management needs a server-only Supabase secret. See Help.",
      503,
    );
  if (
    action === "erase" &&
    !(Date.parse(user.last_sign_in_at || "") > Date.now() - 600000)
  )
    return problem("Sign out and back in before deleting your account.", 403);
  for (const bucket of buckets) {
    const store = admin.storage.from(bucket);
    for (;;) {
      const { data, error } = await store.list(user.id, { limit: 100 });
      if (error) return problem("Could not list your photos. Retry.", 503);
      if (!data.length) break;
      const removal = await store.remove(
        data.map((x) => user.id + "/" + x.name),
      );
      if (removal.error || !removal.data.length)
        return problem("Could not remove all photos. Retry.", 503);
    }
  }
  if (action === "erase") {
    const { error } = await db.auth.signOut({ scope: "global" });
    if (error) return problem("Could not revoke sessions. Retry.", 503);
    const deleted = await admin.auth.admin.deleteUser(user.id);
    if (deleted.error)
      return problem(
        "Photos removed. Sign back in to retry account deletion.",
        503,
      );
  }
  return Response.json({ ok: true });
}
export const GET = handle,
  DELETE = handle;
