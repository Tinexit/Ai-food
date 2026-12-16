import { z } from "zod";
import { guard, problem, server } from "@/lib/server";
export const maxDuration = 45;
const args = z.object({
  mode: z.enum(["meal", "label", "freshness"]),
  produce: z.enum(["apple", "banana", "orange"]).optional(),
  provider: z.enum(["local", "vision"]),
});
export async function POST(req: Request) {
  const blocked = guard(req, "analysis", 12);
  if (blocked) return blocked;
  const host = process.env.AI_INFERENCE_URL,
    secret = process.env.INFERENCE_SECRET;
  if (!host || !secret)
    return problem(
      "AI service is not configured. See Help or add foods manually.",
      503,
    );
  const parsed = args.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!parsed.success) return problem("Invalid scan settings.");
  if (parsed.data.provider === "vision") {
    const user = (await (await server())?.auth.getUser())?.data.user;
    if (!user || process.env.NEXT_PUBLIC_VISION_ENABLED !== "true")
      return problem("Sign in and configure enhanced recognition first.", 403);
  }
  if (
    req.headers.get("content-type") !== "image/jpeg" ||
    Number(req.headers.get("content-length") || Infinity) > 4000000
  )
    return problem("Choose a JPEG below 4 MB.", 415);
  const file = await req.blob();
  if (file.size > 4000000) return problem("Image too large.", 413);
  const data = new FormData();
  data.set("file", file, "photo.jpg");
  try {
    const response = await fetch(
      host + "/api/predict?" + new URLSearchParams(parsed.data),
      {
        method: "POST",
        body: data,
        headers: { Authorization: "Bearer " + secret },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(35000)]),
        cache: "no-store",
        redirect: "error",
      },
    );
    if (response.status === 401)
      return problem("Scanner service credentials need configuration.", 503);
    return Response.json(await response.json(), {
      status: response.status,
      headers: { "Cache-Control": "private,no-store" },
    });
  } catch {
    return problem("Scanner unavailable. Retry or enter a food manually.", 503);
  }
}
