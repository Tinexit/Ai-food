import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { url, key } from "./client";
export async function server() {
  if (!url || !key) return null;
  const jar = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (changes) =>
        changes.forEach(({ name, value, options }) =>
          jar.set(name, value, options),
        ),
    },
  });
}
export function privileged() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  return url && secret
    ? createClient(url, secret, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
}
export function problem(message: string, status = 400) {
  return Response.json(
    { message },
    { status, headers: { "Cache-Control": "private,no-store" } },
  );
}
const limits = new Map<string, { end: number; count: number }>();
export function guard(request: Request, scope: string, max: number) {
  const origin = process.env.APP_ORIGIN || new URL(request.url).origin;
  if (request.method !== "GET" && request.headers.get("origin") !== origin)
    return problem("Invalid request origin.", 403);
  const ip = process.env.VERCEL
    ? request.headers.get("x-vercel-forwarded-for")
    : "local";
  const id = scope + ":" + ip,
    now = Date.now();
  if (limits.size > 2000)
    for (const [k, v] of limits) if (v.end <= now) limits.delete(k);
  let r = limits.get(id);
  if (!r || r.end <= now) {
    r = { end: now + 60000, count: 0 };
    limits.set(id, r);
  }
  if (++r.count > max)
    return problem("Too many requests. Please wait a minute.", 429);
}
