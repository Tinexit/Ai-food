"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  ShieldAlert,
} from "lucide-react";
import { Language, translations } from "@/lib/translations";
import type { AgeGroup, HealthRisk } from "@/lib/api";

interface HealthRiskPanelProps {
  risks: HealthRisk[];
  healthScore: number;
  healthStatus: string;
  healthStatusHi: string;
  ageGroup: AgeGroup;
  language: Language;
}

const ageNoticeKey = {
  Child: "ageContextChild",
  Adult: "ageContextAdult",
  Elderly: "ageContextElderly",
} as const;

export function HealthRiskPanel({
  risks,
  healthScore,
  healthStatus,
  healthStatusHi,
  ageGroup,
  language,
}: HealthRiskPanelProps) {
  const t = translations[language];
  const ageLabel =
    ageGroup === "Child" ? t.child : ageGroup === "Elderly" ? t.elderly : t.adult;
  const localizedStatus =
    language === "hi" && healthStatusHi ? healthStatusHi : healthStatus;
  const statusKey =
    healthScore >= 80
      ? "healthGood"
      : healthScore >= 55
      ? "healthReview"
      : "healthAvoid";
  const statusColor =
    healthScore >= 80
      ? "text-emerald-300 border-emerald-900 bg-emerald-950/40"
      : healthScore >= 55
      ? "text-amber-300 border-amber-900 bg-amber-950/40"
      : "text-rose-300 border-rose-900 bg-rose-950/40";

  return (
    <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5 shadow-xl shadow-black/20 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-start gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-900 bg-rose-950/50 text-rose-400">
            <ShieldAlert className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-base font-bold text-white">{t.healthTitle}</h3>
            <p className="mt-0.5 max-w-lg text-[11px] leading-relaxed text-slate-500">
              {t.healthSubtitle}
            </p>
          </div>
        </div>

        <div className={`rounded-2xl border px-3 py-2 ${statusColor}`}>
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-80">
            <HeartPulse className="h-3.5 w-3.5" />
            {t.healthScore}
          </span>
          <p className="mt-0.5 text-xl font-black tabular-nums">
            {Math.round(healthScore)}
            <span className="ml-1 text-[10px] font-semibold opacity-70">
              /100 · {localizedStatus || t[statusKey]}
            </span>
          </p>
        </div>
      </div>

      <p className="mt-3 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-[11px] text-slate-400">
        <span className="font-semibold text-slate-300">{t.ageTarget}:</span>{" "}
        {ageLabel} · {t[ageNoticeKey[ageGroup]]}
      </p>

      <div className="mt-3 space-y-2">
        {risks.length === 0 && (
          <p className="rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-3 text-xs text-slate-400">
            {t.healthGood}
          </p>
        )}
        {risks.map((risk, index) => {
          const warning = risk.level === "warning";
          const caution = risk.level === "caution";
          const Icon = warning
            ? AlertTriangle
            : caution
            ? AlertCircle
            : CheckCircle2;
          const title =
            language === "hi" && risk.title_hi ? risk.title_hi : risk.title;
          const description =
            language === "hi" && risk.description_hi
              ? risk.description_hi
              : risk.description;
          const unit =
            risk.nutrient === "Sodium" || risk.nutrient === "sodium"
              ? "mg"
              : "g";

          return (
            <div
              key={`${risk.title}-${index}`}
              className={`flex items-start gap-2.5 rounded-2xl border p-3 ${
                warning
                  ? "border-rose-900/70 bg-rose-950/25"
                  : caution
                  ? "border-amber-900/70 bg-amber-950/20"
                  : "border-emerald-900/70 bg-emerald-950/20"
              }`}
            >
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  warning
                    ? "text-rose-400"
                    : caution
                    ? "text-amber-400"
                    : "text-emerald-400"
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <p
                    className={`text-xs font-bold ${
                      warning
                        ? "text-rose-100"
                        : caution
                        ? "text-amber-100"
                        : "text-emerald-100"
                    }`}
                  >
                    {title}
                  </p>
                  {risk.nutrient &&
                    risk.value !== undefined &&
                    risk.value !== null && (
                      <span className="text-[10px] font-semibold tabular-nums text-slate-400">
                        {Number(risk.value).toFixed(
                          unit === "mg" ? 0 : 1
                        )}{" "}
                        {unit}/100g
                        {risk.threshold !== undefined &&
                          risk.threshold !== null && (
                            <span className="text-slate-500">
                              {" "}
                              · limit {risk.threshold} {unit}
                            </span>
                          )}
                      </span>
                    )}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                  {description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
