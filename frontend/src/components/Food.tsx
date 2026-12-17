"use client";
import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Trash2, Search } from "lucide-react";
import { ProduceCrop } from "./ProduceCrop";
import { regional } from "@/lib/recipes";
import { screening } from "@/lib/nutrition";
import { useUI } from "./Shell";
import { useStore } from "./Workspace";
import {
  catalogue,
  dateKey,
  lookup,
  names,
  show,
  total,
  unit,
  type Food,
  type Values,
} from "@/lib/nutrition";
import { jpeg } from "@/lib/image";
import { client } from "@/lib/client";

export const meals = ["Breakfast", "Lunch", "Dinner", "Snack"];
export function Nutrients({ items }: { items: Food[] }) {
  const { calories } = useStore(),
    { t, p } = useUI(),
    vals = total(items),
    keys = Object.keys(names).filter((k) => calories || k !== "kcal");
  const row = (k: string) => (
    <div key={k} className="between nutrient">
      <span>{t(names[k])}</span>
      <b>
        {show(vals[k])} {unit(k)}
      </b>
    </div>
  );
  return (
    <div>
      <div className="stats">
        {keys.slice(0, calories ? 4 : 3).map((k) => (
          <div key={k} className="metric">
            <small>{t(names[k])}</small>
            <strong>{show(vals[k])}</strong>
            {unit(k)}
          </div>
        ))}
      </div>
      {!p.simple && (
        <details>
          <summary>{t("All nutrients")}</summary>
          {keys.map(row)}
        </details>
      )}
      <small>{t("A dash means at least one value is missing.")}</small>
    </div>
  );
}
function Source({ food: f }: { food: Food }) {
  const url =
    f.source === "USDA SR Legacy"
      ? "https://fdc.nal.usda.gov/food-details/" + f.ref + "/nutrients"
      : f.source.includes("Dairy Valley Paneer label")
        ? "https://www.tesco.com/shop/en-GB/products/390095103"
      : f.source.startsWith("Open Food Facts")
        ? "https://world.openfoodfacts.org/product/" + f.ref
        : "";
  return (
    <div className="stack tight">
      <small>
        {f.category || "Food"} ·{" "}
        {url ? (
          <a href={url} target="_blank" rel="noreferrer">
            {f.source} ↗
          </a>
        ) : (
          f.source
        )}{" "}
        {f.note}
      </small>
      {f.serving && <p>Label serving · {f.serving}</p>}
      <small>
        Ingredients · {f.ingredients || "Unavailable"}
        <br />
        Declared allergens · {f.allergens || "Unavailable"}
        <br />
        Dietary compatibility · Check ingredients and preparation.
      </small>
    </div>
  );
}
export function SearchFood({ add }: { add: (f: Food) => void }) {
  const [q, search] = useState(""),
    { t } = useUI();
  const list = catalogue.filter((f) =>
    [f.name, ...(f.aliases || [])].some((s) =>
      s.toLowerCase().includes(q.trim().toLowerCase()),
    ),
  );
  return (
    <div className="stack tight">
      <label>
        <span className="row">
          <Search size={18} />
          {t("Search foods")}
        </span>
        <input
          type="search"
          placeholder="Rice, dal, idli…"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="options">
        {list.map((f) => (
          <button
            className="between"
            key={f.name}
            onClick={() => {
              add({ ...f });
              search("");
            }}
          >
            <span>
              {f.name}
              <small>{f.source}</small>
            </span>
            <Plus size={19} />
          </button>
        ))}
      </div>
      {q.trim() && (
        <button
          className="chip"
          onClick={() => {
            add({ ...lookup(q.trim().slice(0, 120)) });
            search("");
          }}
        >
          Use “{q}”
        </button>
      )}
    </div>
  );
}
function Portion({ food, change }: { food: Food; change: (f: Food) => void }) {
  const [measure, set] = useState("grams"),
    [count, quantity] = useState(1);
  return (
    <div className="row">
      <label>
        Unit
        <select
          value={measure}
          onChange={(e) => {
            set(e.target.value);
            quantity(1);
          }}
        >
          {["grams", "bowl", "katori", "cup", "spoon", "piece", "plate"].map(
            (x) => (
              <option key={x}>{x}</option>
            ),
          )}
        </select>
      </label>
      {measure !== "grams" && (
        <label>
          Count
          <input
            type="number"
            min=".1"
            max="50"
            step=".1"
            value={count || ""}
            onChange={(e) => {
              change({
                ...food,
                grams: (food.grams / (count || 1)) * +e.target.value,
              });
              quantity(+e.target.value);
            }}
          />
        </label>
      )}
      <label>
        {measure === "grams" ? "Serving (g)" : "Grams per " + measure}
        <input
          type="number"
          min=".1"
          max="50000"
          step="any"
          value={food.grams ? +(food.grams / (count || 1)).toFixed(3) : ""}
          onChange={(e) =>
            change({ ...food, grams: +e.target.value * (count || 1) })
          }
        />
      </label>
    </div>
  );
}
function EditValues({
  food,
  change,
}: {
  food: Food;
  change: (f: Food) => void;
}) {
  const { calories } = useStore();
  return (
    <details>
      <summary>Check or enter values per 100 g</summary>
      <p>
        Use a package label or a weighed recipe. Leave missing fields blank.
      </p>
      <div className="columns">
        {Object.keys(names)
          .filter((k) => calories || k !== "kcal")
          .map((k) => (
            <label key={k}>
              {names[k]} ({unit(k)})
              <input
                type="number"
                step="any"
                min="0"
                max="1000000"
                value={food.per100[k] ?? ""}
                onChange={(e) => {
                  const per100: Values = {
                    ...food.per100,
                    [k]: e.target.value === "" ? undefined : +e.target.value,
                  };
                  change({ ...food, source: "User edited", per100 });
                }}
              />
            </label>
          ))}
      </div>
    </details>
  );
}
const colors = [
  "#ffb348",
  "#78f4c1",
  "#fc7da8",
  "#87ceff",
  "#ccfc68",
  "#c593ff",
];
function Picture() {
  const {
      draft: { photo, plate, items },
    } = useStore(),
    [heat, toggle] = useState(false);
  if (!photo || !plate) return null;
  return (
    <div className="stack tight">
      <div
        className="overlay"
        style={{ aspectRatio: plate.width + "/" + plate.height }}
      >
        <Image
          unoptimized
          fill
          alt={heat ? "Model explanation" : "Your scan"}
          src={heat && plate.heat ? plate.heat : photo}
        />
        {!heat && (
          <svg
            viewBox={"0 0 " + plate.width + " " + plate.height}
            aria-label="Numbered food regions"
          >
            {items.map((f, i) =>
              f.polygon?.length ? (
                <g key={i}>
                  <polygon
                    points={f.polygon.map((pt) => pt.join(",")).join(" ")}
                    stroke={colors[i % 6]}
                    fill={colors[i % 6]}
                    fillOpacity=".16"
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={f.polygon[0][0]}
                    y={Math.max(plate.height * 0.07, f.polygon[0][1])}
                    fontSize={plate.height * 0.062}
                    fill="white"
                    stroke="black"
                    strokeWidth={plate.height * 0.009}
                    paintOrder="stroke"
                  >
                    {i + 1}
                  </text>
                </g>
              ) : null,
            )}
            {plate.defects?.map(([x, y, r, b], i) => (
              <rect
                key={i}
                x={x}
                y={y}
                width={r - x}
                height={b - y}
                stroke="#ff5555"
                strokeWidth="4"
                fill="none"
              />
            ))}
          </svg>
        )}
      </div>
      {plate.heat && (
        <>
          <button className="chip" onClick={() => toggle(!heat)}>
            {heat ? "Original photo" : "Show " + plate.method + " heatmap"}
          </button>
          <small>
            Heat shows model influence. It cannot locate pathogens or confirm a
            defect.
          </small>
        </>
      )}
      {plate.defects && <p>{plate.defects.length} candidate defect regions</p>}
      {plate.quality.warning && <p>Photo quality · {plate.quality.warning}</p>}
      <small>
        Model · {plate.model} · API {plate.version} ·{" "}
        <Link href="/about">Evaluation</Link>
      </small>
    </div>
  );
}
export function Explore() {
  const { setDraft } = useStore(),
    { t } = useUI(),
    router = useRouter();
  const [food, pick] = useState<Food>(catalogue[0]);
  return (
    <>
      <h1>{t("Explore foods")}</h1>
      <div className="split">
        <section className="card">
          <SearchFood add={pick} />
        </section>
        <section className="card stack">
          <h2>{food.name}</h2>
          <Source food={food} />
          {regional[food.name] && (
            <div className="notice stack tight">
              <p>
                Start with suggested ingredients, then correct the list and
                enter your actual weights. Missing values stay blank.
              </p>
              <button
                className="chip"
                onClick={() => {
                  setDraft({
                    items: regional[food.name].map((n) => ({
                      ...lookup(n),
                      grams: 0,
                    })),
                    recipeName: food.name,
                  });
                  router.push("/results");
                }}
              >
                Build {food.name} recipe
              </button>
            </div>
          )}
          <Nutrients items={[food]} />
          <Portion key={food.name} food={food} change={pick} />
          <EditValues food={food} change={pick} />
          <button
            className="btn"
            onClick={() => {
              setDraft({ items: [food] });
              router.push("/results");
            }}
          >
            {t("Review meal")}
          </button>
        </section>
      </div>
    </>
  );
}
function DishSummary({ items }: { items: Food[] }) {
  const { calories } = useStore(), { t } = useUI();
  return (
    <section className="card stack tight">
      <h2>{t("Nutrition by dish")}</h2>
      {items.map((food, i) => {
        const values = total([food]);
        return (
          <a key={i} href={"#dish-" + i} className="stack tight border-b py-3">
            <span className="between">
              <strong>{i+1}. {food.name}</strong>
              <span>{show(food.grams)} g</span>
            </span>
            {values.protein == null ? <span>{t("Correct food")} →</span> :
              <small>
                {calories && <b>{show(values.kcal)} kcal · </b>}
                {t(names.protein)} {show(values.protein)} g · {t(names.carbs)} {show(values.carbs)} g · {t(names.fat)} {show(values.fat)} g
              </small>}
          </a>
        );
      })}
    </section>
  );
}

export function Results() {
  const { draft, setDraft, save, busy, retain, message, profile } = useStore(),
    { p, t } = useUI(),
    router = useRouter();
  const { items, plate } = draft;
  const [day, date] = useState(draft.day || dateKey()),
    [title, meal] = useState(draft.title || "Lunch"),
    [notes, note] = useState(draft.notes || ""),
    [label, name] = useState(draft.recipeName || ""),
    [method, cook] = useState(""),
    [weight, yieldG] = useState(0),
    [saving, wait] = useState(false),
    [confirm, check] = useState(false);
  function update(next: Food[]) {
    setDraft({ ...draft, items: next });
    check(false);
  }
  function change(i: number, f: Food) {
    update(items.map((x, j) => (j === i ? f : x)));
  }
  const invalid =
    !items.length ||
    items.length > 60 ||
    items.some(
      (f) =>
        !f.name.trim() ||
        !(f.grams > 0 && f.grams <= 50000) ||
        Object.entries(f.per100).some(
          ([k, v]) =>
            v != null && (v < 0 || v > 1e6 || (unit(k) === "g" && v > 100)),
        ),
    );
  const hasScan = !!plate,
    alerts = screening(items, profile.age_group);
  async function commit(
    tab: "meal_logs" | "recipes" | "saved_foods" | "meal_plans" | "food_scans",
  ) {
    if (saving || invalid || !day) return;
    wait(true);
    let path: string | undefined,
      completed = false;
    try {
      if (tab === "food_scans" && retain && draft.photo) {
        const r = await fetch("/api/photo?bucket=food-scans", {
          method: "POST",
          body: await jpeg(draft.photo),
        });
        const data = await r.json();
        if (!r.ok) {
          message(data.message);
          return;
        }
        path = data.path;
      }
      const isRecipe = tab === "recipes";
      completed = await save(
        tab,
        {
          day,
          title:
            tab === "meal_logs" || tab === "meal_plans"
              ? title
              : tab === "food_scans"
                ? "Inspection"
                : label.trim() || items[0].name,
          details: {
            items,
            notes,
            method,
            photo: path,
            model: plate?.model,
            yield: isRecipe ? weight : undefined,
          },
        },
        tab === "meal_logs" ? draft.edit : undefined,
      );
      if (completed) {
        setDraft({ items: [] });
        router.push(
          tab === "meal_logs"
            ? "/diary?day=" + day
            : tab === "food_scans"
              ? "/history"
              : tab === "meal_plans"
                ? "/planner?day=" + day
                : "/saved",
        );
      }
    } catch {
      message("Save failed. Check your connection.");
    } finally {
      if (path && !completed)
        await client().storage.from("food-scans").remove([path]);
      wait(false);
    }
  }
  const disabled = busy || saving || invalid || !day || !confirm;
  return (
    <>
      <h1>{t("Review meal")}</h1>
      <div className="split results">
        <div className="stack">
          <Picture />
          {plate?.model === "NutriLens Thali v2" && items.length > 0 && <DishSummary items={items} />}
          {plate?.model.startsWith("NutriLens ") && (
            <p className="notice">
              {t("Check each suggested dish. Choose the closest match, remove duplicates and add anything missing.")}
            </p>
          )}
          {plate?.model === "NutriLens Thali v2" && (
            <section className="card stack tight">
              <h2>{t("Add a missed dish")}</h2>
              <div className="row">
                {["Cooked rice", "Dal", "Roti", "Paneer curry", "Plain curd", "Mixed vegetable (sabzi)", "Kachumber salad"].map(dish =>
                  <button type="button" key={dish} className="chip" onClick={() => update([...items, lookup(dish)])}>+ {dish}</button>
                )}
              </div>
            </section>
          )}
          <section className="card stack">
            <h2>{t("Meal total")}</h2>
            <Nutrients items={items} />
            <p>
              {t(
                "Photos cannot reveal exact weight, oil, hidden ingredients or cooking methods. A 100 g starting portion is a reference, not a prediction.",
              )}
            </p>
            <p>
              {!["adult", "elder", "guest"].includes(profile.age_group)
                ? "Explore different foods and colours together with your guardian."
                : profile.age_group === "elder"
                  ? "Consider texture and variety when reviewing meals."
                  : "Check your recipe for added salt, sugar and oil."}
            </p>
            {alerts.length > 0 && (
              <div className="notice">
                At least 20% of the US label Daily Value for this portion ·{" "}
                {alerts.join(" · ")}.{" "}
                <a href="https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels">
                  FDA label reference ↗
                </a>
              </div>
            )}
            {profile.preferences.allergies && (
              <p className="error">
                Check the package or ask the cook about{" "}
                {profile.preferences.allergies}. A photo cannot rule out
                allergens.
              </p>
            )}
          </section>
          <div className="card">
            <SearchFood add={(f) => update([...items, f])} />
          </div>
        </div>
        <div className="stack">
          {!items.length && (
            <p className="notice">
              No items yet. Add a food or <Link href="/scan">start a scan</Link>
              .
            </p>
          )}
          {items.map((f, i) => (
            <section id={"dish-" + i} className="card stack tight scroll-mt-20" key={i + "-" + f.name}>
              <div className="between">
                <h3>
                  {i + 1}. {f.name}
                </h3>
                <button
                  className="icon"
                  aria-label={"Remove " + f.name}
                  onClick={() => update(items.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </button>
              </div>
              {f.confidence != null && (
                <strong>
                  Recognition · {Math.round(100 * f.confidence)}%{" "}
                  {f.confidence < 0.6 ? "· Uncertain" : ""}
                </strong>
              )}
              {f.freshness && (
                <div className="notice">
                  <b>
                    {t(
                      f.freshness === "clear"
                        ? "No visible spoilage detected."
                        : f.freshness === "uncertain"
                          ? "Freshness uncertain."
                          : "Possible visible spoilage.",
                    )}
                  </b>
                  <p>
                    {t("Model confidence")} ·{" "}
                    {show((f.freshConfidence ?? 0) * 100)}% ·{" "}
                    {t("Fruit selected by you")}
                  </p>
                  <p>
                    {t(
                      "A photo cannot establish food safety or detect invisible pathogens, toxins or undeclared allergens.",
                    )}
                  </p>
                </div>
              )}
              {f.name === "Curry" && !f.per100.kcal && (
                <p className="notice">{t("Choose the curry below to calculate nutrition.")}</p>
              )}
              {f.alternatives?.length ? (
                <div className="row">
                  Alternatives{" "}
                  {f.alternatives.map((a) => (
                    <button
                      key={a}
                      className="chip"
                      onClick={() =>
                        change(i, {
                          ...lookup(a),
                          grams: f.grams,
                          polygon: f.polygon,
                        })
                      }
                    >
                      {a}
                    </button>
                  ))}
                </div>
              ) : null}
              <details>
                <summary>{t("Correct food")}</summary>
                <SearchFood
                  add={(food) =>
                    change(i, { ...food, grams: f.grams, polygon: f.polygon })
                  }
                />
              </details>
              <ProduceCrop food={f} change={(food) => change(i, food)} />
              <Source food={f} />
              <small>
                {f.estimate
                  ? "Vision portion estimate · confirm weight"
                  : "Enter the measured weight for each unit."}
              </small>
              <Portion food={f} change={(food) => change(i, food)} />
              <Nutrients items={[f]} />
              {(!p.simple || f.source === "Photographed label") && (
                <EditValues food={f} change={(food) => change(i, food)} />
              )}
            </section>
          ))}
          <section className="card stack">
            <div className="split">
              <label>
                {t("Date")}
                <input
                  type="date"
                  value={day}
                  onChange={(e) => date(e.target.value)}
                />
              </label>
              <label>
                {t("Meal")}
                <select value={title} onChange={(e) => meal(e.target.value)}>
                  {meals.map((m) => (
                    <option key={m} value={m}>
                      {t(m)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Ingredients, oil and preparation
              <textarea
                maxLength={1400}
                value={notes}
                onChange={(e) => note(e.target.value)}
              />
            </label>
            {invalid && (
              <p role="alert">
                Choose 1–60 foods, positive serving weights and valid nutrient
                values.
              </p>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={confirm}
                onChange={(e) => check(e.target.checked)}
              />
              {t("I reviewed the foods, portions and label values.")}
            </label>
            <button
              className="btn"
              disabled={disabled}
              onClick={() => commit("meal_logs")}
            >
              <Check />
              {t(draft.edit ? "Update meal" : "Log meal")}
            </button>
            {hasScan && (
              <button
                className="chip"
                disabled={disabled}
                onClick={() => commit("food_scans")}
              >
                Save to scan history {retain ? "with photo" : "without photo"}
              </button>
            )}
            <button
              className="chip"
              disabled={disabled}
              onClick={() => commit("meal_plans")}
            >
              Add to planner
            </button>
            <details open={!!draft.recipeName}>
              <summary>Favourite or recipe</summary>
              <div className="stack tight">
                <label>
                  Name
                  <input
                    value={label}
                    maxLength={100}
                    onChange={(e) => name(e.target.value)}
                  />
                </label>
                <button
                  className="chip"
                  disabled={disabled}
                  onClick={() => commit("saved_foods")}
                >
                  Save favourite
                </button>
                <label>
                  Cooking method
                  <input
                    value={method}
                    maxLength={100}
                    onChange={(e) => cook(e.target.value)}
                  />
                </label>
                <label>
                  Finished recipe weight (g)
                  <input
                    type="number"
                    min="1"
                    max="50000"
                    value={weight || ""}
                    onChange={(e) => yieldG(+e.target.value)}
                  />
                </label>
                <p>
                  Includes all ingredient amounts. Cooking losses are unknown.
                </p>
                <button
                  className="chip"
                  disabled={
                    disabled || !label.trim() || weight <= 0 || weight > 50000
                  }
                  onClick={() => commit("recipes")}
                >
                  Save recipe
                </button>
              </div>
            </details>
          </section>
        </div>
      </div>
    </>
  );
}
