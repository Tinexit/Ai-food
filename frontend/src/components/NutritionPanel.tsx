"use client";

import {
  Activity,
  AlertCircle,
  Beef,
  Candy,
  Droplet,
  Flame,
  Info,
  MapPin,
  Sprout,
  Wheat,
} from "lucide-react";
import { Language, translations } from "@/lib/translations";
import type { NutritionData } from "@/lib/api";

interface NutritionPanelProps {
  nutrition: NutritionData;
  grams: number;
  onGramsChange: (grams: number) => void;
  language: Language;
}

function scaled(value: number, grams: number): number {
  return (value * grams) / 100;
}

function formatGrams(value: number): string {
  if (value === 0) return "0";
  if (value < 1) return value.toFixed(2);
  return value.toFixed(1);
}

export function NutritionPanel({
  nutrition,
  grams,
  onGramsChange,
  language,
}: NutritionPanelProps) {
  const t = translations[language];

  if (!nutrition.available) {
    return (
      <section className="rounded-3xl border border-amber-900/60 bg-amber-950/20 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <h3 className="text-base font-bold text-amber-100">
              {t.nutritionTitle}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-amber-200/80">
              {t.nutritionUnavailable}
            </p>
            <p className="mt-2 text-[11px] text-amber-300/60">
              {nutrition.source}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const nutrients = [
    {
      label: t.calories,
      value: `${Math.round(scaled(nutrition.calories_kcal, grams))}`,
      unit: "kcal",
      icon: Flame,
      tone: "text-amber-400",
    },
    {
      label: t.protein,
      value: formatGrams(scaled(nutrition.protein_g, grams)),
      unit: "g",
      icon: Beef,
      tone: "text-sky-400",
    },
    {
      label: t.carbs,
      value: formatGrams(scaled(nutrition.carbohydrates_g, grams)),
      unit: "g",
      icon: Wheat,
      tone: "text-orange-400",
    },
    {
      label: t.fat,
      value: formatGrams(scaled(nutrition.fat_g, grams)),
      unit: "g",
      icon: Droplet,
      tone: "text-rose-400",
    },
    {
      label: t.fiber,
      value: formatGrams(scaled(nutrition.fiber_g, grams)),
      unit: "g",
      icon: Sprout,
      tone: "text-emerald-400",
    },
    {
      label: t.sugar,
      value: formatGrams(scaled(nutrition.sugar_g, grams)),
      unit: "g",
      icon: Candy,
      tone: "text-fuchsia-400",
    },
    {
      label: t.sodium,
      value: `${Math.round(scaled(nutrition.sodium_mg, grams))}`,
      unit: "mg",
      icon: Activity,
      tone: "text-cyan-400",
    },
    {
      label: t.satFat,
      value: formatGrams(scaled(nutrition.saturated_fat_g, grams)),
      unit: "g",
      icon: Droplet,
      tone: "text-amber-300",
    },
  ];

  const tip =
    language === "hi" && nutrition.local_produce_tip_hi
      ? nutrition.local_produce_tip_hi
      : nutrition.local_produce_tip;
  const note =
    language === "hi" && nutrition.fssai_note_hi
      ? nutrition.fssai_note_hi
      : nutrition.fssai_note;

  return (
    <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5 shadow-xl shadow-black/20 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-base font-bold text-white">{t.nutritionTitle}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {t.nutritionSubtitle}
          </p>
        </div>
        <span className="rounded-full border border-emerald-900 bg-emerald-950/50 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
          {nutrition.per || "100g"} · {nutrition.source}
        </span>
      </div>

      {/* Portion control */}
      <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.portionTitle}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {t.portionHint}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-900 bg-emerald-950/40 px-3 py-1.5 text-right">
            <span className="text-lg font-black tabular-nums text-emerald-300">
              {grams}
            </span>
            <span className="ml-1 text-[10px] font-semibold text-emerald-500">
              {t.portionGrams}
            </span>
          </div>
        </div>

        <input
          type="range"
          min={25}
          max={400}
          step={5}
          value={grams}
          onChange={(event) => onGramsChange(Number(event.target.value))}
          aria-label={t.portionTitle}
          className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-800 accent-emerald-500"
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[50, 100, 150, 200, 250, 300].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onGramsChange(preset)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                grams === preset
                  ? "border-emerald-700 bg-emerald-950/70 text-emerald-300"
                  : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200"
              }`}
            >
              {preset}g
            </button>
          ))}
        </div>
        <p className="mt-2 text-[10px] text-slate-500">{t.scaledValues}</p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {nutrients.map((nutrient) => {
          const Icon = nutrient.icon;
          return (
            <div
              key={nutrient.label}
              className="rounded-2xl border border-slate-800 bg-slate-950/40 p-3"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {nutrient.label}
                </span>
                <Icon className={`h-3.5 w-3.5 shrink-0 ${nutrient.tone}`} />
              </div>
              <p className="mt-1 text-lg font-extrabold tabular-nums text-white">
                {nutrient.value}
                <span className="ml-1 text-[10px] font-semibold text-slate-500">
                  {nutrient.unit}
                </span>
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 space-y-2">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
          <span>
            <span className="font-semibold text-slate-300">
              {t.allergens}:
            </span>{" "}
            {nutrition.allergens || "—"}
          </span>
          {nutrition.regional_origin && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 text-emerald-500" />
              <span className="font-semibold text-slate-300">
                {t.origin}:
              </span>{" "}
              {nutrition.regional_origin}
            </span>
          )}
        </div>

        {tip && (
          <p className="rounded-xl border border-emerald-900/50 bg-emerald-950/20 px-3 py-2 text-[11px] leading-relaxed text-emerald-200/80">
            💡 <span className="font-semibold">{t.localTip}:</span> {tip}
          </p>
        )}
        {note && (
          <p className="flex items-start gap-1.5 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
            <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
            <span>
              <span className="font-semibold text-slate-300">
                {t.fssaiNote}:
              </span>{" "}
              {note}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
