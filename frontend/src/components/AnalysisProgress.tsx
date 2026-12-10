"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Loader2,
  ScanLine,
  Sparkles,
  X,
} from "lucide-react";
import { Language, translations } from "@/lib/translations";

interface AnalysisProgressProps {
  previewUrl: string;
  language: Language;
  startedAt: number;
  onCancel: () => void;
}

export function AnalysisProgress({
  previewUrl,
  language,
  startedAt,
  onCancel,
}: AnalysisProgressProps) {
  const t = translations[language];
  const [elapsedMs, setElapsedMs] = useState(0);
  const mountedAt = useRef(Date.now());

  useEffect(() => {
    const base = startedAt || mountedAt.current;
    const update = () =>
      setElapsedMs(Math.max(0, Date.now() - base));
    update();
    const timer = window.setInterval(update, 400);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const stepLabels = useMemo(
    () => [
      t.stepPhoto,
      t.stepSegment,
      t.stepFreshness,
      t.stepNutrition,
      t.stepExplain,
    ],
    [t]
  );

  // A truthful, time-based "which stage are we likely in" indicator. It is
  // not a fake completion percentage.
  const thresholds = [0, 650, 1500, 2600, 3800];
  const active = Math.min(
    stepLabels.length - 1,
    thresholds.filter((threshold) => elapsedMs >= threshold).length - 1
  );
  const seconds = (elapsedMs / 1000).toFixed(1);

  return (
    <section
      aria-live="polite"
      className="mx-auto w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/80 shadow-2xl shadow-black/30 backdrop-blur"
    >
      <div className="grid gap-0 md:grid-cols-[0.9fr,1.1fr]">
        <div className="relative min-h-[260px] overflow-hidden bg-black md:min-h-[420px]">
          <img
            src={previewUrl}
            alt=""
            className="h-full w-full object-contain opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-slate-950/30" />
          <div className="absolute inset-x-6 top-6 bottom-6 rounded-2xl border border-emerald-400/40">
            <div className="absolute inset-x-0 top-0 h-0.5 animate-scan bg-gradient-to-r from-transparent via-emerald-300 to-transparent shadow-[0_0_18px_rgba(52,211,153,0.8)]" />
            <span className="absolute -left-px -top-px h-5 w-5 rounded-tl-lg border-l-2 border-t-2 border-emerald-300" />
            <span className="absolute -right-px -top-px h-5 w-5 rounded-tr-lg border-r-2 border-t-2 border-emerald-300" />
            <span className="absolute -bottom-px -left-px h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-emerald-300" />
            <span className="absolute -bottom-px -right-px h-5 w-5 rounded-br-lg border-b-2 border-r-2 border-emerald-300" />
          </div>
          <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-950/80 px-3 py-1.5 text-[11px] font-medium text-emerald-300">
            <ScanLine className="h-3.5 w-3.5" />
            {t.analyzingTitle}
          </div>
        </div>

        <div className="flex flex-col justify-between p-6 sm:p-8">
          <div>
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-emerald-900 bg-emerald-950/50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              <Sparkles className="h-3 w-3" />
              CPU inference
            </div>
            <h2 className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl">
              {t.analyzingTitle}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {t.analyzingSubtitle}
            </p>

            <div className="mt-6 space-y-2.5">
              {stepLabels.map((label, index) => {
                const done = index < active;
                const current = index === active;
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
                      current
                        ? "border-emerald-800 bg-emerald-950/30"
                        : "border-slate-800 bg-slate-950/30"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                        done
                          ? "border-emerald-500 bg-emerald-500 text-slate-950"
                          : current
                          ? "border-emerald-400 bg-emerald-950 text-emerald-300"
                          : "border-slate-700 bg-slate-900 text-slate-500"
                      }`}
                    >
                      {done ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : current ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        done || current ? "text-slate-200" : "text-slate-500"
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500" />
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              {t.analyzingHint}
            </p>
          </div>

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
            <span className="text-[11px] tabular-nums text-slate-500">
              {t.elapsed}: {seconds}s
            </span>
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-700"
            >
              <X className="h-3.5 w-3.5" />
              {t.cancelAnalysis}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
