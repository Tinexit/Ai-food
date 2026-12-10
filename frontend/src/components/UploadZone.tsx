"use client";

import {
  ChangeEvent,
  DragEvent,
  useRef,
  useState,
} from "react";
import { motion } from "framer-motion";
import {
  Camera,
  Droplets,
  Focus,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Sun,
  UploadCloud,
  UserCheck,
} from "lucide-react";
import { Language, translations } from "@/lib/translations";
import { AgeGroup, useAuth } from "@/context/AuthContext";
import { validateImageFile } from "@/lib/image";

interface UploadZoneProps {
  onFileSelected: (file: File) => void;
  onCameraClick: () => void;
  isLoading?: boolean;
  language: Language;
}

interface LocalError {
  message: string;
  messageHi: string;
}

export function UploadZone({
  onFileSelected,
  onCameraClick,
  isLoading = false,
  language,
}: UploadZoneProps) {
  const t = translations[language];
  const { selectedAgeGroup, setSelectedAgeGroup } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [localError, setLocalError] = useState<LocalError | null>(null);
  const [sampleLoading, setSampleLoading] = useState<string | null>(null);

  const ageGroups: { id: AgeGroup; label: string; icon: string; desc: string }[] =
    [
      { id: "Child", label: t.child, icon: "👶", desc: t.childDesc },
      { id: "Adult", label: t.adult, icon: "🧑", desc: t.adultDesc },
      { id: "Elderly", label: t.elderly, icon: "👴", desc: t.elderlyDesc },
    ];

  const acceptFile = (file: File | undefined) => {
    if (!file) return;
    const validation = validateImageFile(file);
    if (!validation.ok) {
      setLocalError({
        message: validation.message ?? "Unsupported image.",
        messageHi: validation.messageHi ?? "यह फोटो समर्थित नहीं है।",
      });
      return;
    }
    setLocalError(null);
    onFileSelected(file);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset immediately so picking the same file fires change again.
    event.target.value = "";
    acceptFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (isLoading) return;
    acceptFile(event.dataTransfer.files?.[0]);
  };

  const loadSample = async (name: string) => {
    if (isLoading) return;
    setLocalError(null);
    setSampleLoading(name);
    try {
      const response = await fetch(`/samples/${name}`);
      if (!response.ok) throw new Error("Sample not found");
      const blob = await response.blob();
      const file = new File([blob], name, {
        type: blob.type || "image/jpeg",
      });
      onFileSelected(file);
    } catch {
      setLocalError({
        message: "Could not load the sample photo.",
        messageHi: "नमूना फोटो लोड नहीं हो सकी।",
      });
    } finally {
      setSampleLoading(null);
    }
  };

  const tips = [
    { icon: Sun, text: t.tipLight },
    { icon: Focus, text: t.tipSteady },
    { icon: Maximize2, text: t.tipFill },
    { icon: Droplets, text: t.tipClean },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* Age selector */}
      <div className="mb-5 rounded-3xl border border-slate-800 bg-slate-900/70 p-3 shadow-xl shadow-black/20 backdrop-blur sm:p-4">
        <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
              {t.ageTitle}
            </span>
          </div>
          <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
            {t.ageHint}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label={t.ageTitle}
          className="relative grid grid-cols-3 gap-1 rounded-2xl border border-slate-800 bg-slate-950/70 p-1"
        >
          {ageGroups.map((group) => {
            const selected = selectedAgeGroup === group.id;
            return (
              <button
                key={group.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setSelectedAgeGroup(group.id)}
                className={`relative z-10 rounded-xl px-2 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  selected
                    ? "font-bold text-white"
                    : "font-medium text-slate-400 hover:text-slate-200"
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="active-age-pill"
                    transition={{ type: "spring", stiffness: 450, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-xl border border-slate-700 bg-slate-800 shadow-md"
                  />
                )}
                <span className="flex items-center justify-center gap-1.5">
                  <span aria-hidden>{group.icon}</span>
                  <span className="text-xs sm:text-sm">{group.label}</span>
                </span>
                <span className="mt-0.5 hidden truncate text-[10px] leading-tight text-slate-500 sm:block">
                  {group.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Drop zone */}
      <motion.div
        animate={{ scale: isDragOver ? 1.01 : 1 }}
        transition={{ type: "spring", stiffness: 350, damping: 25 }}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setIsDragOver(false);
        }}
        onDrop={handleDrop}
        className={`relative rounded-3xl border-2 border-dashed bg-slate-900/80 p-6 text-center shadow-xl shadow-black/20 backdrop-blur transition-colors sm:p-10 ${
          isDragOver
            ? "border-emerald-500 bg-emerald-950/20"
            : "border-slate-700 hover:border-emerald-500/70"
        }`}
      >
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-900/70 bg-gradient-to-tr from-emerald-950/80 to-teal-950/50">
          <UploadCloud className="h-8 w-8 text-emerald-400" strokeWidth={1.8} />
        </div>

        <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
          {t.uploadTitle}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-400">
          {isDragOver ? t.dragActive : t.uploadSubtitle}
        </p>

        <div className="mx-auto mt-6 flex max-w-md flex-col items-center justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 transition hover:from-emerald-500 hover:to-teal-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ImageIcon className="h-4 w-4" />
            )}
            {t.choosePhoto}
          </button>

          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {t.orDivider}
          </span>

          <button
            type="button"
            onClick={onCameraClick}
            disabled={isLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-6 py-3 text-sm font-semibold text-slate-100 transition hover:border-slate-500 hover:bg-slate-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            <Camera className="h-4 w-4 text-emerald-400" />
            {t.useCamera}
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/bmp"
          className="hidden"
          onChange={handleFileChange}
        />

        {localError && (
          <p
            role="alert"
            className="mx-auto mt-4 max-w-md rounded-xl border border-rose-900/70 bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-300"
          >
            {language === "hi" ? localError.messageHi : localError.message}
          </p>
        )}
      </motion.div>

      {/* Tips */}
      <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {t.tipsTitle}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {tips.map((tip) => {
            const Icon = tip.icon;
            return (
              <div
                key={tip.text}
                className="flex items-start gap-2 text-xs leading-relaxed text-slate-400"
              >
                <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span>{tip.text}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Samples */}
      <div className="mt-4 flex flex-col items-start justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/40 px-4 py-3 sm:flex-row sm:items-center">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {t.samplesTitle}
        </span>
        <div className="flex flex-wrap gap-2">
          {[
            { file: "fresh_apple.jpg", label: t.sampleApple },
            { file: "fresh_tomato.jpg", label: t.sampleTomato },
            { file: "rotten_banana.jpg", label: t.sampleBanana },
          ].map((sample) => (
            <button
              key={sample.file}
              type="button"
              onClick={() => void loadSample(sample.file)}
              disabled={isLoading || sampleLoading !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-emerald-700 hover:text-emerald-300 disabled:opacity-50"
            >
              {sampleLoading === sample.file ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <span aria-hidden>🖼️</span>
              )}
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">
        {t.supportedNote}
      </p>
    </div>
  );
}
