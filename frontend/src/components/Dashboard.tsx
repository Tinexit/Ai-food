"use client";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useEffect, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { ScanLine } from "lucide-react";
import Link from "next/link";
import { Pixel } from "./Pixel";
import { useUI } from "./Shell";
import { useStore } from "./Workspace";
import { dateKey, offset, total, show, names } from "@/lib/nutrition";
import { Water } from "./Journal";
function Count({ value }: { value: number }) {
  const { p } = useUI(),
    reduce = useReducedMotion(),
    [n, set] = useState(0);
  useEffect(() => {
    if (!p.motion || reduce) return;
    const a = animate(0, value, { duration: 0.45, onUpdate: set });
    return () => a.stop();
  }, [value, reduce, p.motion]);
  return <>{show(!p.motion || reduce ? value : n)}</>;
}
export default function Dashboard({ page }: { page: string }) {
  const { profile, rows, calories } = useStore(),
    { p, t } = useUI(),
    reduce = useReducedMotion();
  const today = dateKey(),
    meals = rows("meal_logs"),
    water = rows("hydration_logs"),
    daily = meals.filter((m) => m.day === today);
  const [chosen, choose] = useState(
    page === "progress" ? "water" : page === "insights" ? "variety" : "protein",
  );
  const metric = !calories && chosen === "kcal" ? "variety" : chosen;
  const data = Array.from({ length: 7 }, (_, i) => {
    const date = offset(today, i - 6),
      foods = meals
        .filter((m) => m.day === date)
        .flatMap((m) => m.details.items || []);
    return {
      date: date.slice(5),
      ...total(foods),
      variety: new Set(foods.map((f) => f.name)).size,
      water: water
        .filter((m) => m.day === date)
        .reduce((n, e) => n + (e.details.ml || 0), 0),
    } as Record<string, number | string | undefined>;
  });
  const dishes = daily.flatMap((m) => m.details.items || []),
    v = total(dishes),
    goal = rows("nutrition_goals")[0]?.details;
  const home = page === "dashboard",
    keys = ["protein", "carbs", "fat"],
    sum = keys.reduce((n, k) => n + (v[k] || 0), 0),
    complete = keys.every((k) => v[k] != null);
  const labels = { ...names, water: "Water", variety: "Foods" } as Record<
    string,
    string
  >;
  const foods = new Set(
    meals
      .filter((m) => m.day <= today && m.day >= offset(today, -6))
      .flatMap((r) => r.details.items?.map((f) => f.name) || []),
  );
  return (
    <>
      <div className="between">
        <div>
          <p>
            {new Date().toLocaleDateString(p.lang + "-IN", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
          <h1>
            {home
              ? t("Hello") + ", " + profile.name + "!"
              : t(page === "progress" ? "Progress" : "Insights")}
          </h1>
        </div>
        <Link href="/scan" className="btn">
          <ScanLine />
          {t("Scan food")}
        </Link>
      </div>
      <div className="notice row">
        <div className="nori">
          <Pixel size={64} />
        </div>
        <div>
          <h3>
            {foods.size} {t("different foods this week")}
          </h3>
          <p>
            {t(
              profile.age_group === "teen"
                ? "Try a new fruit with a friend."
                : profile.age_group === "child"
                  ? "Can you find three colours on your plate?"
                  : profile.age_group === "elder"
                    ? "Take a water break with Nori."
                    : "Add some variety with a seasonal vegetable.",
            )}
          </p>
        </div>
        {profile.preferences.badges && foods.size >= 5 && (
          <span className="tag">✦ Variety explorer</span>
        )}
      </div>
      <div className="split">
        <section className="card stack">
          <div className="between">
            <h2>{t("Today")}</h2>
            <Link href="/diary">{t("Food diary")} →</Link>
          </div>
          {calories && v.kcal != null && (
            <h3>
              <Count value={v.kcal} /> kcal{" "}
              {goal?.kcal ? " / " + goal.kcal : ""}
            </h3>
          )}
          <div className="rings">
            {keys.map((k, i) => (
              <button
                key={k}
                aria-pressed={metric === k}
                onClick={() => choose(k)}
              >
                <svg viewBox="0 0 80 80" aria-hidden="true">
                  <circle cx={40} cy={40} r={34} stroke="var(--line)" />
                  <circle
                    cx={40}
                    cy={40}
                    r={34}
                    transform="rotate(-90 40 40)"
                    stroke={["#69ab51", "#ef9a4d", "#df7674"][i]}
                    pathLength={100}
                    strokeDasharray={
                      (complete && sum ? (100 * v[k]!) / sum : 0) + " 100"
                    }
                  />
                </svg>
                <b>
                  {v[k] != null ? (
                    <>
                      <Count value={v[k]} /> g
                    </>
                  ) : (
                    "—"
                  )}
                </b>
                {t(names[k])}
              </button>
            ))}
          </div>
          <small>
            {t("Rings show shares by weight when all three macros are known.")}
            {goal?.protein ? " Protein goal " + goal.protein + " g." : ""}
          </small>
        </section>
        <Water compact />
      </div>
      <section className="card stack">
        <div className="between">
          <h2>{t("Weekly trends")}</h2>
          <select
            aria-label="Trend metric"
            value={metric}
            onChange={(e) => choose(e.target.value)}
          >
            {[
              ...keys,
              "fibre",
              "water",
              "variety",
              ...(calories ? ["kcal"] : []),
            ].map((k) => (
              <option key={k} value={k}>
                {t(labels[k])}
              </option>
            ))}
          </select>
        </div>
        <p>
          {t(labels[metric])} ·{" "}
          {metric === "water"
            ? "ml"
            : metric === "variety"
              ? "count"
              : metric === "kcal"
                ? "kcal"
                : "g"}
        </p>
        <div style={{ height: 225 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <XAxis
                dataKey="date"
                tick={{ fill: "var(--dim)", fontSize: 12 }}
              />
              <YAxis width={40} tick={{ fill: "var(--dim)" }} />
              <Tooltip contentStyle={{ background: "var(--paper)" }} />
              <Bar
                name={t(labels[metric])}
                dataKey={metric}
                fill="#659949"
                radius={[7, 7, 0, 0]}
                isAnimationActive={p.motion && !reduce}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <details>
          <summary>{t("View table")}</summary>
          {data.map((d) => (
            <div className="between" key={String(d.date)}>
              <span>{d.date}</span>
              <span>{show(d[metric] as number | undefined)}</span>
            </div>
          ))}
        </details>
      </section>
      <div className="split">
        {(
          [
            ["Food diary", daily, "diary"],
            [
              "History",
              rows("food_scans")
                .filter((r) => r.details.items?.some((f) => f.freshness))
                .slice(0, 4),
              "history",
            ],
          ] as const
        ).map(([title, list, url]) => (
          <section key={url} className="card stack">
            <h2>{t(title)}</h2>
            {list.map((row) => (
              <div key={row.id}>
                <b>{t(row.title)}</b>
                <p>{row.details.items?.map((f) => f.name).join(", ")}</p>
              </div>
            ))}
            {!list.length && <p>{t("Nothing here yet.")}</p>}
            <Link href={"/" + url}>{t("Open")} →</Link>
          </section>
        ))}
      </div>
    </>
  );
}
