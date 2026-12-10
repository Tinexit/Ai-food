"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  ServerCrash,
  ShieldAlert,
  Sparkles,
  UploadCloud,
  WifiOff,
  X,
} from "lucide-react";
import { Header } from "@/components/Header";
import { UploadZone } from "@/components/UploadZone";
import { CameraModal } from "@/components/CameraModal";
import { AnalysisProgress } from "@/components/AnalysisProgress";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { ScanHistoryTable } from "@/components/ScanHistoryTable";
import { Footer } from "@/components/Footer";
import {
  ApiError,
  BackendHealth,
  InspectionResult,
  getBackendHealth,
  inspectFoodImage,
  AgeGroup,
} from "@/lib/api";
import { compressImage, formatBytes } from "@/lib/image";
import { Language, translations } from "@/lib/translations";
import { useAuth } from "@/context/AuthContext";

type Stage = "idle" | "preview" | "analyzing" | "result" | "error";
type HealthState = "checking" | "online" | "degraded" | "offline";

const QUALITY_ERROR_CODES = new Set([
  "image_too_dark",
  "image_too_bright",
  "image_too_blurry",
  "no_food_detected",
  "low_confidence",
]);

const NETWORK_ERROR_CODES = new Set([
  "network_error",
  "timeout",
  "model_unavailable",
]);

export default function Home() {
  const { selectedAgeGroup, setSelectedAgeGroup, token } = useAuth();

  const [language, setLanguage] = useState<Language>("en");
  const [stage, setStage] = useState<Stage>("idle");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileSizes, setFileSizes] = useState<{
    original: number;
    compressed: number;
  } | null>(null);
  const [result, setResult] = useState<InspectionResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [healthState, setHealthState] = useState<HealthState>("checking");
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const previewUrlRef = useRef<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const t = translations[language];

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("nutrilens_language");
      if (saved === "en" || saved === "hi") setLanguage(saved);
    } catch {
      // localStorage can be unavailable in private mode.
    }
  }, []);

  const checkHealth = useCallback(async () => {
    setHealthState("checking");
    try {
      const data = await getBackendHealth();
      if (!mountedRef.current) return;
      setHealth(data);
      setHealthState(data.status === "ok" ? "online" : "degraded");
    } catch {
      if (!mountedRef.current) return;
      setHealth(null);
      setHealthState("offline");
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const handleLanguageChange = (next: Language) => {
    setLanguage(next);
    try {
      window.localStorage.setItem("nutrilens_language", next);
    } catch {
      // ignore storage failures
    }
  };

  const releasePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  };

  const handleReset = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    releasePreview();
    setPendingFile(null);
    setFileSizes(null);
    setResult(null);
    setError(null);
    setLocalError(null);
    setStage("idle");
  };

  const handleFileSelected = async (file: File) => {
    setLocalError(null);
    setIsPreparing(true);
    try {
      const compressed = await compressImage(file);
      if (!mountedRef.current) return;

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const url = URL.createObjectURL(compressed);
      previewUrlRef.current = url;

      setPendingFile(compressed);
      setFileSizes({ original: file.size, compressed: compressed.size });
      setPreviewUrl(url);
      setResult(null);
      setError(null);
      setStage("preview");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      if (!mountedRef.current) return;
      setLocalError(
        language === "hi"
          ? "यह फोटो पढ़ी नहीं जा सकी। दूसरी JPG, PNG या WEBP फोटो चुनें।"
          : "This photo could not be read. Choose another JPG, PNG or WEBP image."
      );
    } finally {
      if (mountedRef.current) setIsPreparing(false);
    }
  };

  const runInspection = async (file: File, ageGroup: AgeGroup) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setError(null);
    setStartedAt(Date.now());
    setStage("analyzing");

    try {
      const response = await inspectFoodImage(
        file,
        language,
        ageGroup,
        token,
        controller.signal
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      setResult(response);
      setStage("result");
      setHealthState("online");
      setHistoryRefreshKey((value) => value + 1);
    } catch (caught) {
      if (!mountedRef.current) return;
      const apiError =
        caught instanceof ApiError
          ? caught
          : new ApiError(
              "unexpected_error",
              caught instanceof Error
                ? caught.message
                : "The inspection failed unexpectedly.",
              "जांच में अनपेक्षित त्रुटि हुई।",
              { retryable: true }
            );

      if (apiError.code === "cancelled" || controller.signal.aborted) {
        return;
      }
      if (NETWORK_ERROR_CODES.has(apiError.code)) {
        setHealthState("offline");
      }
      setError(apiError);
      setStage("error");
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  };

  // Kept separate so TypeScript narrows the file before calling the API.
  const handleAnalyze = () => {
    if (!pendingFile) return;
    void runInspection(pendingFile, selectedAgeGroup);
  };

  const handleReanalyze = () => {
    if (!pendingFile) return;
    void runInspection(pendingFile, selectedAgeGroup);
  };

  const handleCancelAnalysis = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setStage(pendingFile ? "preview" : "idle");
  };

  const handleRetry = () => {
    // Re-sending a dark or blurry photo would just fail the same quality gate,
    // so send the user straight back to the camera instead.
    if (error && QUALITY_ERROR_CODES.has(error.code)) {
      setIsCameraOpen(true);
      return;
    }
    if (pendingFile) {
      void runInspection(pendingFile, selectedAgeGroup);
    } else {
      handleReset();
    }
  };

  const errorIsQuality = error ? QUALITY_ERROR_CODES.has(error.code) : false;
  const errorIsNetwork = error ? NETWORK_ERROR_CODES.has(error.code) : false;

  const compressedNotSmaller =
    fileSizes !== null && fileSizes.compressed >= fileSizes.original;

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-slate-950 text-slate-100 selection:bg-emerald-500 selection:text-white">
      <div className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[500px] w-[1000px] -translate-x-1/2 bg-gradient-to-b from-emerald-500/10 via-teal-500/5 to-transparent blur-3xl" />
      <div className="pointer-events-none absolute -right-24 top-1/3 -z-10 h-[400px] w-[400px] bg-emerald-600/5 blur-[120px]" />

      <Header
        language={language}
        onLanguageChange={handleLanguageChange}
        isInspecting={stage === "analyzing"}
        onNewScan={handleReset}
        showNewScanButton={stage === "result" || stage === "preview"}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">
        {/* Backend status banner */}
        {healthState === "offline" && (
          <div
            role="status"
            className="mb-5 flex flex-col gap-3 rounded-2xl border border-rose-900/70 bg-rose-950/25 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div>
                <p className="text-xs font-bold text-rose-200">
                  {t.offlineBanner}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-rose-200/70">
                  {t.offlineBannerBody}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void checkHealth()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-800 bg-rose-950/50 px-3 py-1.5 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-900/50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t.retryConnection}
            </button>
          </div>
        )}

        {healthState === "degraded" && (
          <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-900/70 bg-amber-950/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="text-xs font-bold text-amber-200">
                  {t.backendDegraded}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-amber-200/70">
                  {health
                    ? `stage1=${health.stage1_loaded} · stage2=${health.stage2_loaded}`
                    : t.offlineBannerBody}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void checkHealth()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-800 bg-amber-950/50 px-3 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-900/50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t.retryConnection}
            </button>
          </div>
        )}

        {/* Local file error */}
        {localError && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-2xl border border-rose-900/70 bg-rose-950/25 px-4 py-3"
          >
            <p className="flex items-start gap-2 text-xs leading-relaxed text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {localError}
            </p>
            <button
              type="button"
              onClick={() => setLocalError(null)}
              aria-label={t.close}
              className="rounded-lg p-1 text-rose-300 transition hover:bg-rose-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <AnimatePresence mode="wait">
          {stage === "idle" && (
            <motion.div
              key="upload"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.3 }}
              className="my-auto flex w-full flex-col items-center"
            >
              <div className="mx-auto mb-7 max-w-2xl text-center sm:mb-9">
                <div className="mb-3.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-400 shadow-sm">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t.heroBadge}
                </div>
                <h1 className="text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl">
                  {t.heroTitle}
                </h1>
                <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
                  {t.heroSubtitle}
                </p>
              </div>

              <UploadZone
                onFileSelected={(file) => void handleFileSelected(file)}
                onCameraClick={() => setIsCameraOpen(true)}
                isLoading={isPreparing}
                language={language}
              />
            </motion.div>
          )}

          {stage === "preview" && previewUrl && (
            <motion.section
              key="preview"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.3 }}
              className="mx-auto w-full max-w-3xl"
            >
              <div className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/80 shadow-2xl shadow-black/30">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-5">
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      {t.previewTitle}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {t.previewSubtitle}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/70 bg-emerald-950/40 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    {t.fileReady}
                  </span>
                </div>

                <div className="relative bg-black">
                  <img
                    src={previewUrl}
                    alt={t.previewTitle}
                    className="max-h-[52vh] w-full object-contain"
                  />
                  <div className="pointer-events-none absolute inset-4 rounded-2xl border border-emerald-400/25" />
                </div>

                <div className="space-y-4 p-4 sm:p-5">
                  {fileSizes && (
                    <p className="text-[11px] text-slate-500">
                      {formatBytes(fileSizes.compressed)}
                      {!compressedNotSmaller && (
                        <>
                          {" · "}
                          {t.compressedTo}{" "}
                          {Math.max(
                            1,
                            Math.round(
                              (1 - fileSizes.compressed / fileSizes.original) *
                                100
                            )
                          )}
                          %
                        </>
                      )}
                    </p>
                  )}

                  <div>
                    <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <ImageIcon className="h-3.5 w-3.5 text-emerald-500" />
                      {t.targetAge}
                    </p>
                    <div
                      role="radiogroup"
                      aria-label={t.targetAge}
                      className="grid grid-cols-3 gap-1.5"
                    >
                      {(
                        [
                          { id: "Child", icon: "👶" },
                          { id: "Adult", icon: "🧑" },
                          { id: "Elderly", icon: "👴" },
                        ] as const
                      ).map((option) => {
                        const active = selectedAgeGroup === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setSelectedAgeGroup(option.id)}
                            className={`rounded-xl border px-2 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                              active
                                ? "border-emerald-700 bg-emerald-950/50 text-emerald-300"
                                : "border-slate-800 bg-slate-950/40 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                            }`}
                          >
                            <span aria-hidden className="mr-1">
                              {option.icon}
                            </span>
                            {t[option.id.toLowerCase() as "child" | "adult" | "elderly"]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={handleAnalyze}
                      disabled={!pendingFile || isPreparing}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 transition hover:from-emerald-500 hover:to-teal-500 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isPreparing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      {t.analyzeButton}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCameraOpen(true)}
                      disabled={isPreparing}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4 text-emerald-400" />
                      {t.retakePhoto}
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      disabled={isPreparing}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-800 px-4 py-3 text-xs font-semibold text-slate-400 transition hover:border-slate-600 hover:text-slate-200 disabled:opacity-50"
                    >
                      <UploadCloud className="h-4 w-4" />
                      {t.chooseDifferent}
                    </button>
                  </div>

                  <p className="text-center text-[10px] leading-relaxed text-slate-500">
                    {t.analyzingHint}
                  </p>
                </div>
              </div>
            </motion.section>
          )}

          {stage === "analyzing" && previewUrl && (
            <motion.div
              key="analyzing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full"
            >
              <AnalysisProgress
                previewUrl={previewUrl}
                language={language}
                startedAt={startedAt}
                onCancel={handleCancelAnalysis}
              />
            </motion.div>
          )}

          {stage === "error" && error && (
            <motion.section
              key="error"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              role="alert"
              className="mx-auto w-full max-w-2xl overflow-hidden rounded-3xl border border-rose-900/60 bg-slate-900/80 shadow-2xl shadow-black/30"
            >
              <div className="flex items-start gap-3 border-b border-slate-800 p-5 sm:p-6">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
                    errorIsNetwork
                      ? "border-rose-900 bg-rose-950/50 text-rose-400"
                      : "border-amber-900 bg-amber-950/40 text-amber-400"
                  }`}
                >
                  {errorIsNetwork ? (
                    <ServerCrash className="h-5 w-5" />
                  ) : errorIsQuality ? (
                    <ShieldAlert className="h-5 w-5" />
                  ) : (
                    <AlertCircle className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    {error.code}
                  </p>
                  <h2 className="mt-0.5 text-lg font-black tracking-tight text-white sm:text-xl">
                    {errorIsNetwork
                      ? t.errorNetworkTitle
                      : errorIsQuality
                      ? language === "hi"
                        ? "फोटो दोबारा लें"
                        : "Retake the photo"
                      : t.errorTitle}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    {language === "hi" ? error.messageHi : error.message}
                  </p>
                  {errorIsNetwork && (
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                      {t.errorBackendBody}
                    </p>
                  )}
                </div>
              </div>

              {errorIsQuality && (
                <div className="border-b border-slate-800 px-5 py-4 sm:px-6">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {t.tipsTitle}
                  </p>
                  <ul className="space-y-1.5">
                    {[t.tipLight, t.tipSteady, t.tipFill, t.tipClean].map(
                      (tip) => (
                        <li
                          key={tip}
                          className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-400"
                        >
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-500" />
                          {tip}
                        </li>
                      )
                    )}
                  </ul>
                </div>
              )}

              {previewUrl && (
                <div className="bg-black/40 p-4">
                  <img
                    src={previewUrl}
                    alt={t.previewTitle}
                    className="mx-auto max-h-56 rounded-xl border border-slate-800 object-contain"
                  />
                </div>
              )}

              <div className="flex flex-col gap-2 p-5 sm:flex-row sm:justify-end sm:p-6">
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={!error.retryable}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:from-emerald-500 hover:to-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {errorIsQuality ? t.retakePhoto : t.errorRetry}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {t.errorChooseAnother}
                </button>
              </div>
            </motion.section>
          )}

          {stage === "result" && result && previewUrl && (
            <motion.div
              key="result"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="w-full"
            >
              <ResultsDashboard
                result={result}
                originalImageSrc={previewUrl}
                language={language}
                selectedAgeGroup={selectedAgeGroup}
                onAgeGroupChange={setSelectedAgeGroup}
                onReset={handleReset}
                onRetake={() => setIsCameraOpen(true)}
                onReanalyze={handleReanalyze}
                isReanalyzing={false}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <ScanHistoryTable
          refreshTrigger={historyRefreshKey}
          language={language}
        />
      </main>

      <CameraModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={(blob) => {
          setIsCameraOpen(false);
          const file = new File([blob], "camera-photo.jpg", {
            type: blob.type || "image/jpeg",
          });
          void handleFileSelected(file);
        }}
        language={language}
      />

      <Footer language={language} />
    </div>
  );
}
