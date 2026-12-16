import { NextResponse } from "next/server";
import { server } from "@/lib/server";
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams,
    code = query.get("code"),
    api = await server();
  const origin = process.env.APP_ORIGIN || new URL(req.url).origin;
  let next = "/login?error=expired";
  if (api && code) {
    const { error } = await api.auth.exchangeCodeForSession(code);
    if (!error) {
      if (query.get("flow") === "reset") next = "/reset";
      else {
        const { data, error: profileError } = await api
          .from("profiles")
          .select("id")
          .maybeSingle();
        next = data || profileError ? "/dashboard" : "/onboarding";
      }
    }
  }
  return NextResponse.redirect(new URL(next, origin), {
    headers: { "Cache-Control": "private,no-store" },
  });
}
