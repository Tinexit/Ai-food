"use client";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Droplets, Trash2, Plus, ScanLine } from "lucide-react";
import { Pixel } from "./Pixel";
import { useUI } from "./Shell";
import { useStore, type Entry } from "./Workspace";
import { meals, Nutrients } from "./Food";
import {
  dateKey,
  offset,
  show,
  total,
  type Food,
  lookup,
} from "@/lib/nutrition";
import { client } from "@/lib/client";

export function DatePicker({
  day,
  set,
}: {
  day: string;
  set: (day: string) => void;
}) {
  const { t } = useUI();
  return (
    <label>
      {t("Date")}
      <input
        type="date"
        value={day}
        onChange={(e) => {
          if (e.target.value) set(e.target.value);
        }}
      />
    </label>
  );
}
export function useDay() {
  const raw = useSearchParams().get("day") || "";
  return useState(
    /^\d{4}-\d\d-\d\d$/.test(raw) && !Number.isNaN(Date.parse(raw))
      ? raw
      : dateKey(),
  );
}
export function Collection({
  page,
}: {
  page: "diary" | "history" | "saved" | "planner";
}) {
  const { setDraft, rows, remove, profile, message } = useStore(),
    { t } = useUI(),
    router = useRouter();
  const [day, set] = useDay(),
    [diet, filter] = useState(profile.preferences.diet || "All");
  const diary = page === "diary",
    plan = page === "planner",
    history = page === "history";
  const tab = diary
    ? "meal_logs"
    : plan
      ? "meal_plans"
      : history
        ? "food_scans"
        : "saved_foods";
  const title = diary
    ? "Food diary"
    : plan
      ? "Planner"
      : history
        ? "History"
        : "Saved";
  const list = rows(tab),
    today = list.filter((m) => m.day === day);
  const week = Array.from({ length: 7 }, (_, i) => offset(day, i));
  const grocery = new Map<string, number>();
  list
    .filter((m) => week.includes(m.day))
    .flatMap((m) => m.details.items || [])
    .forEach((f) => grocery.set(f.name, (grocery.get(f.name) || 0) + f.grams));
  const [photo, preview] = useState<{ id: string; url: string }>();
  const start = (items: Food[], entry?: Entry, edit = false) => {
    setDraft({
      items,
      title: entry && meals.includes(entry.title) ? entry.title : undefined,
      day,
      edit: edit ? entry?.id : undefined,
      notes: entry?.details.notes,
    });
    router.push("/results");
  };
  function card(r: Entry, recipe = false) {
    const { items = [], notes, method, yield: weight } = r.details;
    const totals = total(items);
    const serve = () => {
      if (weight)
        start([
          {
            name: r.title,
            source: "Your recipe",
            ingredients: items.map((i) => i.name).join(", "),
            note: method,
            grams: weight,
            per100: Object.fromEntries(
              Object.entries(totals).map(([k, v]) => [k, (v! * 100) / weight]),
            ),
          },
        ]);
    };
    return (
      <section key={r.id} className="card stack tight">
        <div className="between">
          <h3>{t(r.title)}</h3>
          <button
            className="icon"
            aria-label={"Delete " + r.title}
            onClick={() => remove(recipe ? "recipes" : tab, r.id)}
          >
            <Trash2 />
          </button>
        </div>
        <small>
          {r.day} {method} {weight ? "· " + weight + " g cooked" : ""}{" "}
          {r.details.model}
        </small>
        {items.map((f, i) => (
          <div className="between" key={i}>
            <b>
              {f.name} · {show(f.grams)} g
            </b>
            <small>
              {f.freshness
                ? f.freshness === "clear"
                  ? "No visible spoilage detected"
                  : f.freshness === "spoilage"
                    ? "Possible visible spoilage"
                    : "Freshness uncertain"
                : f.source}
            </small>
          </div>
        ))}
        {notes && <p>{notes}</p>}
        {photo?.id === r.id && (
          <Image
            unoptimized
            width={500}
            height={400}
            alt="Saved scan"
            src={photo.url}
          />
        )}
        <div className="row">
          {diary && (
            <button className="chip" onClick={() => start(items, r, true)}>
              {t("Edit")}
            </button>
          )}
          <button className="chip" onClick={() => start(items, r)}>
            {diary
              ? t("Repeat meal")
              : recipe
                ? "Use ingredients"
                : t("Review meal")}
          </button>
          {recipe && (
            <button className="chip" onClick={serve}>
              Serve recipe
            </button>
          )}
          {history && r.details.photo && (
            <button
              className="chip"
              onClick={async () => {
                const { data, error } = await client()
                  .storage.from("food-scans")
                  .createSignedUrl(r.details.photo!, 90);
                if (error) message("Photo unavailable or removed.");
                else preview({ id: r.id, url: data.signedUrl });
              }}
            >
              View photo
            </button>
          )}
        </div>
      </section>
    );
  }
  const choices = [
    ["Idli", "South India", "Vegetarian"],
    ["Dosa", "South India", "Vegetarian"],
    ["Boiled egg", "All regions", "Eggetarian"],
    ["Palak paneer", "North India", "Vegetarian"],
    ["Ragi mudde", "Karnataka", "Vegan"],
    ["Jolada rotti", "Karnataka", "Vegan"],
    ["Chicken breast", "All regions", "Non-vegetarian"],
    ["Apple", "All regions", "Jain"],
  ];
  const visible = diary
    ? today
    : plan
      ? list
          .filter((r) => week.includes(r.day))
          .sort((a, b) => a.day.localeCompare(b.day))
      : list;
  return (
    <>
      <div className="between">
        <h1>{t(title)}</h1>
        <button className="btn" onClick={() => start([])}>
          <Plus />
          {t(
            plan
              ? "Plan meal"
              : page === "saved"
                ? "Create recipe"
                : "Add food",
          )}
        </button>
      </div>
      <div className="row">
        <DatePicker day={day} set={set} />
        <Link className="chip" href="/scan">
          <span className="row">
            <ScanLine size={19} />
            {t("Scan food")}
          </span>
        </Link>
        <Link href="/saved">{t("Saved")}</Link>
      </div>
      {diary && today.length > 0 && (
        <Nutrients items={today.flatMap((x) => x.details.items || [])} />
      )}
      {plan && (
        <>
          <div className="row">
            {week.map((d) => (
              <button
                key={d}
                aria-pressed={day === d}
                className="chip"
                onClick={() => set(d)}
              >
                {d.slice(5)}
              </button>
            ))}
          </div>
          <details open>
            <summary>Grocery list · 7 days from {day}</summary>
            {grocery.size ? (
              [...grocery].map(([name, g]) => (
                <label key={day + name} className="check">
                  <input type="checkbox" />
                  {name} · {show(g)} g
                </label>
              ))
            ) : (
              <p>Add meals to build a list.</p>
            )}
          </details>
          <section className="card stack tight">
            <h3>Regional ideas</h3>
            <label>
              Dietary preference
              <select value={diet} onChange={(e) => filter(e.target.value)}>
                {[
                  "All",
                  "Vegetarian",
                  "Vegan",
                  "Eggetarian",
                  "Non-vegetarian",
                  "Jain",
                  "Other",
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <div className="row">
              {choices
                .filter(
                  ([, , d]) =>
                    ["All", "Non-vegetarian", "Other"].includes(diet) ||
                    diet === d ||
                    (["Vegetarian", "Eggetarian"].includes(diet) &&
                      ["Vegetarian", "Vegan", "Jain"].includes(d)) ||
                    (diet === "Vegan" && d === "Jain"),
                )
                .map(([name, region]) => (
                  <button
                    key={name}
                    className="chip"
                    onClick={() => start([lookup(name)])}
                  >
                    {name} · {region}
                  </button>
                ))}
            </div>
            <small>
              Suggestions assume a compatible recipe. Check ingredients before
              planning.
            </small>
          </section>
        </>
      )}
      {!visible.length && (
        <div className="card row">
          <Pixel name="book" size={66} />
          <p>
            {t("Nothing here yet.")}{" "}
            {history ? (
              <Link href="/scan">{t("Scan food")}</Link>
            ) : (
              <Link href="/explore">{t("Explore foods")}</Link>
            )}
          </p>
        </div>
      )}
      <div className="split">{visible.map((r) => card(r))}</div>
      {page === "saved" && (
        <>
          <h2>{t("Recipes")}</h2>
          <div className="split">
            {rows("recipes").map((r) => card(r, true))}
          </div>
        </>
      )}
      {diary && (
        <>
          <h2>{t("Previous meals")}</h2>
          <div className="split">
            {list
              .filter((r) => r.day !== day)
              .slice(0, 8)
              .map((r) => card(r))}
          </div>
        </>
      )}
    </>
  );
}
export function Water({ compact = false }: { compact?: boolean }) {
  const [day, set] = useDay(),
    { profile, rows, save, remove, busy } = useStore(),
    { t } = useUI();
  const [ml, amount] = useState(250),
    [id, edit] = useState<string>();
  const list = rows("hydration_logs").filter((e) => e.day === day);
  const sum = list.reduce((a, x) => a + (x.details.ml || 0), 0),
    goal = profile.preferences.water;
  async function add(n: number, entry?: string) {
    if (
      await save(
        "hydration_logs",
        { title: "Water", day, details: { ml: n } },
        entry,
      )
    ) {
      edit(undefined);
      amount(250);
    }
  }
  return (
    <section className="card stack">
      <div className="between">
        <h2>{t("Hydration")}</h2>
        {compact ? (
          <Link href="/hydration">{t("Edit")}</Link>
        ) : (
          <DatePicker
            day={day}
            set={(d) => {
              edit(undefined);
              set(d);
            }}
          />
        )}
      </div>
      <div className="row">
        <div className="glass" aria-hidden="true">
          <i
            style={{
              height:
                Math.min(100, goal ? (100 * sum) / goal : sum ? 65 : 0) + "%",
            }}
          />
        </div>
        <div>
          <h2>{sum} ml</h2>
          <p>{goal ? "Goal · " + goal + " ml" : t("Water logged")}</p>
        </div>
      </div>
      <div className="row">
        {[150, 250, 500].map((v) => (
          <button
            disabled={busy}
            className="chip"
            key={v}
            onClick={() => add(v)}
          >
            + {v} ml
          </button>
        ))}
      </div>
      {!compact && (
        <>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void add(ml, id);
            }}
          >
            <label>
              Millilitres
              <input
                type="number"
                required
                min={1}
                max={5000}
                value={ml || ""}
                onChange={(e) => amount(+e.target.value)}
              />
            </label>
            <button disabled={busy} className="btn">
              <Droplets />
              {t(id ? "Update" : "Add water")}
            </button>
          </form>
          {list.map((x) => (
            <div key={x.id} className="between">
              <b>{x.details.ml} ml</b>
              <button
                onClick={() => {
                  edit(x.id);
                  amount(x.details.ml!);
                }}
              >
                {t("Edit")}
              </button>
              <button
                className="icon"
                aria-label="Delete water"
                onClick={() => {
                  edit(undefined);
                  void remove("hydration_logs", x.id);
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <Link href="/settings">Set an optional goal and reminders →</Link>
        </>
      )}
    </section>
  );
}
