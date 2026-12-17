import { regional } from "./recipes";
import foods from "./foods.json";
import { z } from "zod";
export const names: Record<string, string> = {
  kcal: "Energy",
  protein: "Protein",
  carbs: "Carbohydrates",
  fat: "Total fat",
  fibre: "Fibre",
  sugar: "Total sugars",
  added: "Added sugars",
  saturated: "Saturated fat",
  mono: "Monounsaturated fat",
  poly: "Polyunsaturated fat",
  trans: "Trans fat",
  calcium: "Calcium",
  iron: "Iron",
  magnesium: "Magnesium",
  potassium: "Potassium",
  sodium: "Sodium",
  zinc: "Zinc",
  a: "Vitamin A (RAE)",
  b12: "Vitamin B12",
  c: "Vitamin C",
  d: "Vitamin D",
  e: "Vitamin E",
  k: "Vitamin K",
  folate: "Folate",
};
export function unit(k: string) {
  return k === "kcal"
    ? k
    : [
          "calcium",
          "iron",
          "magnesium",
          "potassium",
          "sodium",
          "zinc",
          "c",
          "e",
        ].includes(k)
      ? "mg"
      : ["a", "b12", "d", "k", "folate"].includes(k)
        ? "µg"
        : "g";
}
export type Values = Record<string, number | undefined>;
export type Food = {
  name: string;
  source: string;
  ref?: string;
  note?: string;
  category?: string;
  aliases?: string[];
  per100: Values;
  grams: number;
  ingredients?: string;
  allergens?: string;
  serving?: string;
  confidence?: number;
  freshConfidence?: number;
  freshness?: string;
  alternatives?: string[];
  polygon?: number[][];
  estimate?: boolean;
};
// Illustrative compositions in grams per 100 g finished portion. No ingredient
// or quantity is inferred from a photo. Only report shared nutrient fields.
const examples: Record<string, Record<string, number>> = {
  "Dal (cooked lentils)": {"Lentils (boiled)": 65, Water: 27, Tomato: 5, "Sunflower oil": 3},
  "Paneer curry": {Paneer: 45, Tomato: 30, Onion: 15, "Plain curd": 6, "Sunflower oil": 4},
  "Kachumber salad": {Cucumber: 50, Tomato: 30, Onion: 20},
  "Cucumber raita": {"Plain curd": 80, Cucumber: 20},
  "Mixed vegetable (sabzi)": {Potato: 35, Cauliflower: 30, Carrot: 15, "Green peas": 15, "Sunflower oil": 5},
  Chole: {"Chickpeas (boiled)": 65, Tomato: 20, Onion: 10, "Sunflower oil": 5},
  "Vegetable pulao": {"Cooked rice": 75, Carrot: 10, "Green peas": 10, "Sunflower oil": 5},
  Biryani: {"Cooked rice": 65, Potato: 12, Onion: 8, "Plain curd": 6, "Green peas": 4, "Butter oil": 5},
};
function reference(name: string, parts: Record<string, number>): Food {
  const base = foods.find((f) => f.name === name);
  const ingredients = Object.entries(parts).map(([ingredient, grams]) => {
    const food = foods.find((f) => f.name === ingredient);
    if (!food) throw new Error("Missing reference ingredient " + ingredient);
    return {...food, grams};
  });
  const per100 = total(ingredients);
  delete per100.sodium; // Added salt is unknown.
  return {
    name, grams: 100, category: "Example recipe", per100,
    aliases: base?.aliases ?? [],
    source: parts.Paneer ? "USDA + Dairy Valley Paneer label" : "USDA SR Legacy ingredients",
    note: "Example per 100 g • " + ingredients.map(f => f.grams + " g " + f.name).join(", ") +
      ". Adjust for your recipe. Added salt and cooking losses are unknown.",
  };
}
export const catalogue: Food[] = [
  ...foods.filter(f => !Object.hasOwn(examples,f.name)),
  ...Object.entries(examples).map(([name,parts]) => reference(name,parts)),
  ...Object.keys(regional).filter(name => !Object.hasOwn(examples,name)).map((name) => ({
    name,
    aliases: name === "Bisi bele bath" ? ["bisibele bath"] : [],
    source: "Recipe needed",
    category: "Regional dish",
    grams: 100,
    per100: {},
  })),
];
export function lookup(name: string): Food {
  const key = name.trim().toLowerCase();
  return (
    catalogue.find((f) =>
      [f.name, ...(f.aliases || [])].some((a) => a.toLowerCase() === key),
    ) ?? { name, source: "Unmatched", per100: {}, grams: 100 }
  );
}
export function total(items: Food[]): Values {
  const out: Values = {};
  for (const k of Object.keys(names))
    if (
      items.length &&
      items.every((f) => Number.isFinite(f.per100[k]) && f.grams > 0)
    )
      out[k] = items.reduce(
        (sum, f) => sum + (f.grams * f.per100[k]!) / 100,
        0,
      );
  return out;
}
export function show(v?: number) {
  return v == null ? "—" : v > 0 && v < 0.01 ? "<0.01" : String(+v.toFixed(2));
}
export const plate = z.object({
  model: z.string(),
  version: z.string(),
  width: z.number().positive(),
  height: z.number().positive(),
  heat: z.string().optional(),
  method: z.string().optional(),
  defects: z.array(z.array(z.number())).nullish(),
  quality: z.object({ warning: z.string().nullish() }),
  items: z.array(
    z.object({
      name: z.string().min(1).max(160),
      confidence: z.number().min(0).max(1).optional(),
      grams: z.number().positive().nullish(),
      polygon: z.array(z.array(z.number())),
      alternatives: z.array(z.string()),
      freshConfidence: z.number().optional(),
      freshness: z.enum(["uncertain", "clear", "spoilage"]).optional(),
    }),
  ),
  label: z
    .object({
      name: z.string(),
      per100: z.record(z.string(), z.number().min(0).max(1e6)),
      ingredients: z.string().nullish(),
      allergens: z.string().nullish(),
    })
    .optional(),
});
export type Plate = z.infer<typeof plate>;
export function matchPlate(data: Plate): Food[] {
  if (data.label)
    return [
      {
        ...data.label,
        ingredients: data.label.ingredients ?? undefined,
        allergens: data.label.allergens ?? undefined,
        grams: 100,
        source: "Photographed label",
      },
    ];
  return data.items.map((row) => {
    const f = lookup(row.name);
    return {
      ...f,
      ...row,
      name: f.name,
      grams: row.grams ?? 100,
      estimate: !!row.grams,
    };
  });
}
export function product(raw: unknown, code: string): Food | null {
  const schema = z.object({
    product_name: z.string().min(1),
    nutriments: z.record(z.string(), z.unknown()).optional(),
    ingredients_text: z.string().optional(),
    allergens_tags: z.array(z.string()).optional(),
    serving_size: z.string().optional(),
    nutrition_data_per: z.string().optional(),
    nova_group: z.number().optional(),
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data,
    per100: Values = {};
  const field: Record<string, string> = {
    kcal: "energy-kcal",
    protein: "proteins",
    carbs: "carbohydrates",
    fat: "fat",
    sugar: "sugars",
    fibre: "fiber",
    saturated: "saturated-fat",
    added: "added-sugars",
    trans: "trans-fat",
    mono: "monounsaturated-fat",
    poly: "polyunsaturated-fat",
    c: "vitamin-c",
    b12: "vitamin-b12",
    d: "vitamin-d",
    calcium: "calcium",
    sodium: "sodium",
    iron: "iron",
    potassium: "potassium",
    magnesium: "magnesium",
    zinc: "zinc",
  };
  const volume =
    p.nutrition_data_per === "100ml" ||
    /\bml\b|\dml/i.test(p.serving_size || "");
  if (!volume)
    for (const [k, n] of Object.entries(field)) {
      const v = p.nutriments?.[n + "_100g"];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0)
        per100[k] = v * (unit(k) === "mg" ? 1000 : unit(k) === "µg" ? 1e6 : 1);
    }
  return {
    name: p.product_name.slice(0, 160),
    source: "Open Food Facts · ODbL",
    ref: code,
    category: "Packaged",
    ingredients: p.ingredients_text,
    allergens: p.allergens_tags?.join(", "),
    grams: 100,
    per100,
    serving: p.serving_size,
    note: [
      volume
        ? "Volume label. Confirm values per 100 g manually."
        : "Check the label and confirm values are per 100 g.",
      p.nova_group ? "NOVA group " + p.nova_group : "",
    ].join(" "),
  };
}
export const adult = (age: string) => age === "adult" || age === "elder";
export function dateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function offset(day: string, n: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function screening(items: Food[], age: string) {
  if (!adult(age)) return [];
  const values = total(items);
  const reference: Record<string, number> = {
    sodium: 2300,
    added: 50,
    saturated: 20,
  };
  return Object.entries(reference).flatMap(([k, dv]) => {
    const n = values[k];
    return n != null && n >= dv * 0.2
      ? [names[k] + " · " + Math.round((n * 100) / dv) + "%"]
      : [];
  });
}
