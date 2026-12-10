"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Flame,
  ImageOff,
  Layers,
  MapPin,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  ShieldX,
  Sparkles,
  Users,
} from "lucide-react";
import { Language, translations } from "@/lib/translations";
import type {
  AgeGroup,
  HealthRisk,
  InspectionResult,
  InspectedItem,
} from "@/lib/api";
import { NutritionPanel } from "./NutritionPanel";
import { HealthRiskPanel } from "./HealthRiskPanel";

interface ResultsDashboardProps {
  result: InspectionResult;
  originalImageSrc: string;
  language: Language;
  selectedAgeGroup: AgeGroup;
  onAgeGroupChange: (age: AgeGroup) => void;
  onReset: () => void;
  onRetake?: () => void;
  onReanalyze: () => void;
  isReanalyzing?: boolean;
}

type VerdictTone = {
  border: string;
  bg: string;
  text: string;
  icon: typeof ShieldCheck;
  label: string;
};

function itemTone(quality: string) {
  if (quality === "Fresh") {
    return {
      border: "border-emerald-900/70",
      bg: "bg-emerald-950/30",
      text: "text-emerald-300",
      badge: "border-emerald-900 bg-emerald-950/60 text-emerald-300",
      dot: "bg-emerald-400",
    };
  }
  if (quality === "Rotten") {
    return {
      border: "border-rose-900/70",
      bg: "bg-rose-950/30",
      text: "text-rose-300",
      badge: "border-rose-900 bg-rose-950/60 text-rose-300",
      dot: "bg-rose-400",
    };
  }
  return {
    border: "border-amber-900/70",
    bg: "bg-amber-950/25",
    text: "text-amber-300",
    badge: "border-amber-900 bg-amber-950/60 text-amber-300",
    dot: "bg-amber-400",
  };
}

function gradeTone(grade: string) {
  if (grade === "A") return "border-emerald-700 bg-emerald-950/60 text-emerald-300";
  if (grade === "B") return "border-amber-700 bg-amber-950/60 text-amber-300";
  if (grade === "C") return "border-rose-700 bg-rose-950/60 text-rose-300";
  return "border-slate-700 bg-slate-900 text-slate-400";
}

export function ResultsDashboard({
  result,
  originalImageSrc,
  language,
  selectedAgeGroup,
  onAgeGroupChange,
  onReset,
  onRetake,
  onReanalyze,
  isReanalyzing = false,
}: ResultsDashboardProps) {
  const t = translations[language];
  const isHi = language === "hi";

  const ageLabel = (age: AgeGroup) => {
    if (age === "Child") return t.child;
    if (age === "Elderly") return t.elderly;
    return t.adult;
  };

  const [selectedId, setSelectedId] = useState<number>(
    result.items[0]?.item_id ?? 1
  );
  const [portionGrams, setPortionGrams] = useState(100);

  useEffect(() => {
    setSelectedId(result.items[0]?.item_id ?? 1);
    setPortionGrams(100);
  }, [result]);

  const selected: InspectedItem | undefined = useMemo(
    () =>
      result.items.find((item) => item.item_id === selectedId) ??
      result.items[0],
    [result.items, selectedId]
  );

  useEffect(() => {
    setPortionGrams(100);
  }, [selected?.item_id]);

  const itemName = (item: InspectedItem) =>
    isHi
      ? item.label_hi || item.label_localized || item.label
      : item.label;

  const itemSecondary = (item: InspectedItem) => {
    if (!isHi) {
      return item.label_source === "classifier" ? item.label : undefined;
    }
    return item.label;
  };

  const qualityLabel = (quality: string) => {
    if (quality === "Fresh") return t.fresh;
    if (quality === "Rotten") return t.rotten;
    return t.uncertain;
  };

  const sourceLabel = (source: InspectedItem["label_source"]) => {
    if (source === "classifier") return t.detectionSourceClassifier;
    if (source === "fallback") return t.detectionSourceFallback;
    return t.detectionSourceSegmentation;
  };

  const verdictTone: VerdictTone = useMemo(() => {
    if (result.plate_verdict === "Safe") {
      return {
        border: "border-emerald-800/80",
        bg: "from-emerald-950/60 via-slate-900 to-slate-900",
        text: "text-emerald-300",
        icon: CheckCircle2,
        label: t.verdictSafe,
      };
    }
    if (result.plate_verdict === "Unsafe") {
      return {
        border: "border-rose-900/80",
        bg: "from-rose-950/50 via-slate-900 to-slate-900",
        text: "text-rose-300",
        icon: ShieldX,
        label: t.verdictUnsafe,
      };
    }
    return {
      border: "border-amber-900/80",
      bg: "from-amber-950/40 via-slate-900 to-slate-900",
      text: "text-amber-300",
      icon: AlertTriangle,
      label: t.verdictCaution,
    };
  }, [result.plate_verdict, t]);

  const VerdictIcon = verdictTone.icon;
  const summary = isHi
    ? result.verdict_summary_hi || result.message_hi
    : result.verdict_summary || result.message;
  const disclaimer = isHi
    ? result.disclaimer_hi || t.resultDisclaimer
    : result.disclaimer || t.resultDisclaimer;
  const selectedTone = itemTone(selected?.quality_class ?? "Uncertain");
  const ageChanged = selectedAgeGroup !== result.target_age_group;

  const heatmapNote =
    result.explanation_method === "gradcam"
      ? t.heatmapGradcamNote
      : result.explanation_method === "occlusion"
      ? t.heatmapOcclusionNote
      : t.heatmapNoneNote;

  return (
    <div className="w-full space-y-4">
      {/* Verdict */}
      <section
        className={`overflow-hidden rounded-3xl border bg-gradient-to-br ${verdictTone.border} ${verdictTone.bg} shadow-2xl shadow-black/30`}
      >
        <div className="flex flex-col gap-4 p-5 sm:p-6 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3.5">
            <span
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-slate-950/50 ${verdictTone.text}`}
            >
              <VerdictIcon className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                {t.verdictLabel}
              </p>
              <h2 className={`mt-0.5 text-2xl font-black tracking-tight ${verdictTone.text}`}>
                {verdictTone.label}
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                {summary}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 md:max-w-xs md:justify-end">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300">
              <Layers className="h-3.5 w-3.5 text-emerald-400" />
              {result.total_items_detected} {t.itemsDetected}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-900/70 bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {result.fresh_items_count} {t.freshCount}
            </span>
            {result.rotten_items_count > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-900/70 bg-rose-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                {result.rotten_items_count} {t.rottenCount}
              </span>
            )}
            {result.uncertain_items_count > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-900/70 bg-amber-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300">
                <CircleHelp className="h-3.5 w-3.5" />
                {result.uncertain_items_count} {t.uncertainCount}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300">
              <Clock3 className="h-3.5 w-3.5 text-slate-400" />
              {Math.round(result.processing_ms)} ms
            </span>
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300">
              <Users className="h-3.5 w-3.5 text-sky-400" />
              <span className="sr-only">{t.targetAge}</span>
              <select
                value={selectedAgeGroup}
                onChange={(event) =>
                  onAgeGroupChange(event.target.value as AgeGroup)
                }
                aria-label={t.targetAge}
                className="cursor-pointer bg-transparent text-[11px] font-semibold text-slate-200 outline-none"
              >
                <option value="Child" className="bg-slate-900 text-slate-200">
                  {t.child}
                </option>
                <option value="Adult" className="bg-slate-900 text-slate-200">
                  {t.adult}
                </option>
                <option value="Elderly" className="bg-slate-900 text-slate-200">
                  {t.elderly}
                </option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/70 px-5 py-2.5 text-[10px] text-slate-500 sm:px-6">
          <span className="inline-flex items-center gap-1">
            <ScanLine className="h-3 w-3" />
            {t.modelPipeline}
          </span>
          <span className="text-slate-700">·</span>
          <span>v{result.model_version}</span>
          {result.segmentation_fallback && (
            <>
              <span className="text-slate-700">·</span>
              <span className="text-amber-400">{t.wholeImageFallback}</span>
            </>
          )}
        </div>
      </section>

      {/* Retake prompt for uncertain results */}
      {result.status === "uncertain" && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-900/60 bg-amber-950/20 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p className="text-xs leading-relaxed text-amber-200/90">
              {isHi
                ? "फोटो में कुछ हिस्से अस्पष्ट हैं। अच्छी रोशनी में दोबारा फोटो लेने पर परिणाम बेहतर होगा।"
                : "Some items were not clear enough to grade. A retake in brighter, steadier light will give a better result."}
            </p>
          </div>
          {onRetake && (
            <button
              type="button"
              onClick={onRetake}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-700/70 bg-amber-950/50 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-900/50"
            >
              <Camera className="h-3.5 w-3.5" />
              {t.retakePhoto}
            </button>
          )}
        </div>
      )}

      {/* Re-analyze for a changed age group */}
      {ageChanged && (
        <div className="flex flex-col gap-3 rounded-2xl border border-sky-900/60 bg-sky-950/20 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
            <div>
              <p className="text-xs font-bold text-sky-200">
                {t.reanalyzeTitle}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-sky-200/70">
                {t.reanalyzeBody.replace(
                  "{age}",
                  ageLabel(result.target_age_group)
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onReanalyze}
            disabled={isReanalyzing}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-sky-700/70 bg-sky-950/50 px-3 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-900/50 disabled:opacity-50"
          >
            {isReanalyzing ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {isReanalyzing
              ? t.reanalyzing
              : t.reanalyzeButton.replace("{age}", ageLabel(selectedAgeGroup))}
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        {/* Image + item chips */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4 shadow-xl shadow-black/20 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">{t.originalPhoto}</h3>
            <span className="rounded-full border border-slate-700 bg-slate-950/50 px-2 py-0.5 text-[10px] text-slate-400">
              {result.image_width} × {result.image_height} px
            </span>
          </div>

          <div
            className="relative w-full overflow-hidden rounded-2xl border border-slate-800 bg-black"
            style={{
              aspectRatio: `${result.image_width} / ${result.image_height}`,
            }}
          >
            <img
              src={originalImageSrc}
              alt={t.originalPhoto}
              className="h-full w-full object-contain"
            />
            <svg
              viewBox={`0 0 ${result.image_width} ${result.image_height}`}
              className="absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {result.items.map((item) => {
                const isSelected = item.item_id === selected?.item_id;
                const tone = itemTone(item.quality_class);
                const stroke = isSelected
                  ? "#34d399"
                  : item.quality_class === "Rotten"
                  ? "#fb7185"
                  : item.quality_class === "Fresh"
                  ? "#a7f3d0"
                  : "#fcd34d";
                const polygon =
                  item.mask_polygon && item.mask_polygon.length >= 3
                    ? item.mask_polygon
                        .map((point) => `${point[0]},${point[1]}`)
                        .join(" ")
                    : null;
                const [x1, y1, x2, y2] = item.bbox;
                return (
                  <g key={item.item_id}>
                    {polygon ? (
                      <polygon
                        points={polygon}
                        fill={
                          isSelected
                            ? "rgba(16,185,129,0.22)"
                            : "rgba(15,23,42,0.06)"
                        }
                        stroke={stroke}
                        strokeWidth={isSelected ? 3 : 1.5}
                        vectorEffect="non-scaling-stroke"
                      />
                    ) : (
                      <rect
                        x={x1}
                        y={y1}
                        width={Math.max(1, x2 - x1)}
                        height={Math.max(1, y2 - y1)}
                        fill={
                          isSelected
                            ? "rgba(16,185,129,0.18)"
                            : "rgba(15,23,42,0.04)"
                        }
                        stroke={stroke}
                        strokeWidth={isSelected ? 3 : 1.5}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </g>
                );
              })}
            </svg>
            <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-slate-950/75 px-2.5 py-1 text-[10px] font-medium text-slate-200 backdrop-blur">
              <span className={`h-1.5 w-1.5 rounded-full ${selectedTone.dot}`} />
              {selected ? itemName(selected) : t.itemsTitle}
            </div>
          </div>

          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {result.items.map((item) => {
              const tone = itemTone(item.quality_class);
              const active = item.item_id === selected?.item_id;
              return (
                <button
                  key={item.item_id}
                  type="button"
                  onClick={() => setSelectedId(item.item_id)}
                  aria-pressed={active}
                  className={`flex min-w-[140px] shrink-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                    active
                      ? "border-emerald-700 bg-emerald-950/30"
                      : "border-slate-800 bg-slate-950/40 hover:border-slate-600"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[11px] font-black ${gradeTone(
                      item.quality_grade
                    )}`}
                  >
                    {item.quality_grade}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-semibold text-slate-200">
                      {itemName(item)}
                    </span>
                    <span className={`flex items-center gap-1 text-[10px] ${tone.text}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                      {qualityLabel(item.quality_class)}
                      <span className="text-slate-500">
                        · {Math.round(item.confidence * 100)}%
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {result.stage1_classes.length > 0 && (
            <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <MapPin className="h-3 w-3 text-emerald-500" />
                {t.labelScopeTitle}
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                {result.stage1_classes.join(" · ")}
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                {t.labelScopeBody}
              </p>
            </div>
          )}
        </section>

        {/* Selected item detail */}
        <section className="space-y-4">
          {selected && (
            <div className={`rounded-3xl border ${selectedTone.border} ${selectedTone.bg} p-4 shadow-xl shadow-black/20 sm:p-5`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    {t.itemSelected}
                  </span>
                  <h3 className="mt-0.5 truncate text-xl font-black tracking-tight text-white">
                    {itemName(selected)}
                  </h3>
                  {itemSecondary(selected) &&
                    itemSecondary(selected) !== itemName(selected) && (
                      <p className="truncate text-[11px] text-slate-500">
                        {itemSecondary(selected)}
                      </p>
                    )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${selectedTone.badge}`}>
                      {qualityLabel(selected.quality_class)}
                    </span>
                    <span className="rounded-full border border-slate-700 bg-slate-950/50 px-2 py-0.5 text-[10px] text-slate-400">
                      {sourceLabel(selected.label_source)}
                    </span>
                    <span className="rounded-full border border-slate-700 bg-slate-950/50 px-2 py-0.5 text-[10px] text-slate-400">
                      {t.labelConfidence}:{" "}
                      {Math.round(selected.label_confidence * 100)}%
                    </span>
                  </div>
                </div>
                <div
                  className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border ${gradeTone(
                    selected.quality_grade
                  )}`}
                >
                  <span className="text-xl font-black leading-none">
                    {selected.quality_grade}
                  </span>
                  <span className="mt-0.5 text-[8px] font-bold uppercase tracking-wider opacity-70">
                    {t.grade}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                    {t.qualityScore}
                  </p>
                  <p className="text-lg font-black tabular-nums text-white">
                    {Math.round(selected.quality_score)}
                    <span className="ml-0.5 text-[10px] font-semibold text-slate-500">
                      /100
                    </span>
                  </p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                      style={{
                        width: `${Math.max(
                          3,
                          Math.min(100, selected.quality_score)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                    {t.confidence}
                  </p>
                  <p className="text-lg font-black tabular-nums text-white">
                    {Math.round(selected.confidence * 100)}
                    <span className="ml-0.5 text-[10px] font-semibold text-slate-500">
                      %
                    </span>
                  </p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400"
                      style={{
                        width: `${Math.max(
                          3,
                          Math.min(100, selected.confidence * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Sparkles className="h-3 w-3 text-emerald-500" />
                  {t.explanationTitle}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  {isHi
                    ? selected.explanation_hi || selected.explanation
                    : selected.explanation}
                </p>
              </div>
            </div>
          )}

          {/* Heatmap */}
          <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4 shadow-xl shadow-black/20 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
                <Flame className="h-4 w-4 text-rose-400" />
                {t.heatmapTitle}
              </h3>
              <span className="rounded-full border border-slate-700 bg-slate-950/50 px-2 py-0.5 text-[10px] uppercase tracking-wider text-slate-400">
                {result.explanation_method}
              </span>
            </div>

            {selected?.gradcam_base64 ? (
              <>
                <div className="mt-3 overflow-hidden rounded-2xl border border-slate-800 bg-black">
                  <img
                    src={selected.gradcam_base64}
                    alt={t.heatmapTitle}
                    className="max-h-64 w-full object-contain"
                  />
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                  {heatmapNote}
                </p>
              </>
            ) : (
              <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 p-3">
                <ImageOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <p className="text-[11px] font-semibold text-slate-300">
                    {t.heatmapUnavailable}
                  </p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
                    {heatmapNote}
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Nutrition + health for the selected item */}
      {selected && (
        <div className="grid gap-4 lg:grid-cols-2">
          <NutritionPanel
            nutrition={selected.nutrition}
            grams={portionGrams}
            onGramsChange={setPortionGrams}
            language={language}
          />
          <HealthRiskPanel
            risks={selected.health_risks as HealthRisk[]}
            healthScore={selected.health_score}
            healthStatus={selected.health_status}
            healthStatusHi={selected.health_status_hi}
            ageGroup={result.target_age_group}
            language={language}
          />
        </div>
      )}

      {/* Disclaimer + actions */}
      <div className="rounded-2xl border border-amber-900/50 bg-amber-950/15 px-4 py-3">
        <p className="text-[10px] leading-relaxed text-amber-200/70">
          <span className="font-bold text-amber-200">
            {isHi ? "चेतावनी:" : "Disclaimer:"}
          </span>{" "}
          {disclaimer}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:from-emerald-500 hover:to-teal-500"
        >
          <RotateCcw className="h-4 w-4" />
          {t.chooseDifferent}
        </button>
        {onRetake && (
          <button
            type="button"
            onClick={onRetake}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            <Camera className="h-4 w-4 text-emerald-400" />
            {t.retakePhoto}
          </button>
        )}
      </div>
    </div>
  );
}
