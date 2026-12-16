import sharp from "sharp";
import { server, guard, privileged, problem } from "@/lib/server";
import { z } from "zod";
export async function POST(req: Request) {
  const limited = guard(req, "image", 15);
  if (limited) return limited;
  const db = await server(),
    user = (await db?.auth.getUser())?.data.user;
  if (!user || !db) return problem("Sign in first.", 401);
  const admin = privileged();
  if (!admin)
    return problem(
      "Photo storage is not configured. Disable image retention or configure the server secret.",
      503,
    );
  const { data } = await db
    .from("user_preferences")
    .select("retain_images")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!data?.retain_images)
    return problem("Enable image retention first.", 403);
  const bucket = z
    .enum(["food-scans", "avatars", "analysis-overlays", "nutrition-labels"])
    .safeParse(new URL(req.url).searchParams.get("bucket"));
  if (!bucket.success) return problem("Unknown photo type.");
  if (
    req.headers.get("content-type") !== "image/jpeg" ||
    Number(req.headers.get("content-length") || Infinity) > 4000000
  )
    return problem("Use a JPEG below 4 MB.", 415);
  try {
    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length > 4000000 || bytes.readUInt16BE(0) !== 0xffd8)
      return problem("Invalid JPEG.", 415);
    const clean = await sharp(bytes, { limitInputPixels: 16000000 })
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .jpeg()
      .toBuffer();
    const path = user.id + "/" + crypto.randomUUID() + ".jpg";
    const { error } = await admin.storage
      .from(bucket.data)
      .upload(path, clean, { contentType: "image/jpeg" });
    if (error)
      return problem("Upload failed. Retry or turn off photo retention.", 503);
    return Response.json({ path, bucket: bucket.data });
  } catch {
    return problem("Could not decode this photo.", 422);
  }
}
