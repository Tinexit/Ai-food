import { guard, problem } from "@/lib/server";
import { product } from "@/lib/nutrition";
export async function GET(req: Request) {
  const block = guard(req, "barcode", 24);
  if (block) return block;
  const code = new URL(req.url).searchParams.get("code") || "";
  if (!/^(?:\d{8}|\d{12,14})$/.test(code))
    return problem("Enter an 8, 12, 13 or 14 digit barcode.");
  try {
    const result = await fetch(
      "https://world.openfoodfacts.org/api/v2/product/" +
        code +
        ".json?fields=product_name,nutriments,ingredients_text,allergens_tags,serving_size,nutrition_data_per,nova_group",
      {
        headers: {
          "User-Agent": "NutriLensAI/2.0 (https://github.com/Tinexit/Ai-food)",
        },
        signal: AbortSignal.timeout(9000),
        next: { revalidate: 3600 },
      },
    );
    if (result.status === 404)
      return problem("Product not found. Enter the label manually.", 404);
    if (!result.ok) throw Error();
    const food = product((await result.json()).product, code);
    return food
      ? Response.json(food)
      : problem("Product not found. Enter the label manually.", 404);
  } catch {
    return problem("Product service unavailable. Please retry.", 503);
  }
}
