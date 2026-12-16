import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { url, key } from "@/lib/client";
export async function proxy(req: NextRequest) {
  let out = NextResponse.next({ request: req });
  const path = req.nextUrl.pathname;
  // Supabase returns failed OAuth state checks to the site root. Discard
  // callback parameters without retrying a one-time code or changing sessions.
  if (
    req.method === "GET" &&
    (path === "/" || path === "/auth/callback") &&
    req.nextUrl.searchParams.get("error_code") === "bad_oauth_state"
  ) {
    return NextResponse.redirect(new URL("/login?error=oauth-state", req.url), {
      status: 303,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  const secure = ["/admin", "/family", "/onboarding", "/reset"].includes(path);
  let allowed = false,
    admin = false;
  if (url && key) {
    const api = createServerClient(url, key, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (entries, headers) => {
          entries.forEach(({ name, value }) => req.cookies.set(name, value));
          out = NextResponse.next({ request: req });
          entries.forEach(({ name, value, options }) =>
            out.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([name, value]) =>
            out.headers.set(name, value),
          );
        },
      },
    });
    const { data } = await api.auth.getUser();
    allowed = !!data.user;
    admin = data.user?.app_metadata?.role === "admin";
  }
  if (secure && !allowed)
    return NextResponse.redirect(new URL("/login", req.url));
  if (path === "/admin" && !admin)
    return new NextResponse("Access denied", { status: 403 });
  if (secure || allowed || path.startsWith("/auth/"))
    out.headers.set("Cache-Control", "private,no-store");
  return out;
}
export const config = { matcher: ["/((?!_next/|api/|samples/|.*\\..*).*)"] };
