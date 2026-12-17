import { test, expect } from "vitest";
import {
  screening,
  adult,
  lookup,
  matchPlate,
  plate,
  product,
  total,
  offset,
  catalogue,
} from "../src/lib/nutrition";
test("USDA source and portions stay attached", () => {
  const rice = lookup("rice"),
    apple = lookup("सेब");
  expect(rice.ref).toBe("169757");
  expect(total([{ ...rice, grams: 150 }, apple]).kcal).toBe(247);
  expect(total([rice, { ...apple, grams: 50 }]).kcal).toBe(156);
  expect(catalogue.filter((x) => x.source === "USDA SR Legacy")).toHaveLength(
    71,
  );
});
test("thali portions and recipe assumptions remain independent", () => {
  const dishes = ["Cooked rice","Dal","Roti","Paneer curry","Plain curd","Kachumber salad"];
  const items = matchPlate(plate.parse({
    version:"2.2", model:"NutriLens Thali v2", width:900, height:700, quality:{},
    items:dishes.map(name => ({name,polygon:[],alternatives:[]})),
  }));
  for (const item of items) {
    for (const key of ["kcal","protein","carbs","fat"]) expect(item.per100[key]).toBeGreaterThan(0);
  }
  const before = total(items);
  items[0].grams = 150;
  expect(total(items).kcal).toBeCloseTo(before.kcal!+65);
  expect(items[3].note).toContain("45 g Paneer");
  expect(items[3].per100.sodium).toBeUndefined();
  expect(total([...items,lookup("Curry")]).kcal).toBeUndefined();
  expect(lookup("Paneer").per100.kcal).toBe(262);
  for (const entry of catalogue.filter(f => f.category === "Example recipe")) {
    for (const key of ["kcal","protein","carbs","fat"]) expect(entry.per100[key]).toBeGreaterThan(0);
  }
});
test("unknowns propagate and actual zero survives", () => {
  expect(lookup("Bisi bele bath").source).toBe("Recipe needed");
  expect(total([lookup("apple"), lookup("new dish")]).kcal).toBeUndefined();
  expect(total([]).protein).toBeUndefined();
  expect(total([lookup("rice")]).sugar).toBe(0.05);
  expect(total([lookup("rice")]).c).toBe(0);
  expect(total([lookup("idli")]).iron).toBeUndefined();
});
test("multi-region labels stay independent from freshness", () => {
  const data = plate.parse({
    version: "2",
    model: "test",
    width: 240,
    height: 200,
    quality: {},
    items: ["roti", "rice"].map((name) => ({
      name,
      confidence: 0.41,
      polygon: [],
      alternatives: [],
    })),
  });
  const foods = matchPlate(data);
  expect(foods[0].freshness).toBeUndefined();
  expect(foods[1].ref).toBe("169757");
  expect(foods[0].confidence).toBe(0.41);
});
test("product labels convert sodium grams to mg and distinguish unknown from zero", () => {
  const item = product(
    { product_name: "test", nutriments: { sodium_100g: 0.2, sugars_100g: 0 } },
    "00000000",
  );
  expect(item?.per100).toEqual({ sodium: 200, sugar: 0 });
  expect(product({}, "00000000")).toBeNull();
  expect(
    product(
      {
        product_name: "test",
        serving_size: "250 ml",
        nutriments: { sugars_100g: 6 },
      },
      "00000000",
    )?.per100,
  ).toEqual({});
});
test("age groups and local date boundaries", () => {
  expect(["child", "teen", "guest"].some(adult)).toBe(false);
  expect(adult("elder")).toBe(true);
  expect(offset("2026-01-01", -1)).toBe("2025-12-31");
});

test("screening uses added sugar only and has no restriction prompts for minors", () => {
  const food = { ...lookup("rice"), per100: { sugar: 60, sodium: 460 } };
  expect(screening([food], "child")).toEqual([]);
  expect(screening([food], "teen")).toEqual([]);
  expect(screening([food], "adult")).toEqual(["Sodium · 20%"]);
  expect(screening([food, lookup("unknown")], "elder")).toEqual([]);
});
