"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  Flame,
  History,
  Loader2,
  LogIn,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Language, translations } from "@/lib/translations";
import {
  ApiError,
  ScanHistoryItem,
  deleteScanHistoryApi,
  getScanHistoryApi,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface ScanHistoryTableProps {
  refreshTrigger?: number;
  language: Language;
}

const ageIcon = (age: string) => {
  if (age === "Child") return "👶";
  if (age === "Elderly") return "👴";
  return "🧑";
};

export function ScanHistoryTable({
  refreshTrigger = 0,
  language,
}: ScanHistoryTableProps) {
  const t = translations[language];
  const { token, isAuthenticated, isLoading: authLoading } = useAuth();
  const [scans, setScans] = useState<ScanHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const fetchScans = useCallback(async () => {
    if (!token) {
      setScans([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getScanHistoryApi(token, 20);
      setScans(data);
    } catch (fetchError) {
      setError(
        fetchError instanceof ApiError
          ? language === "hi"
            ? fetchError.messageHi
            : fetchError.message
          : t.historyError
      );
    } finally {
      setLoading(false);
    }
  }, [token, language, t.historyError]);

  useEffect(() => {
    if (isAuthenticated && token) {
      void fetchScans();
    } else {
      setScans([]);
      setError(null);
    }
  }, [isAuthenticated, token, refreshTrigger, fetchScans]);

  const handleDelete = async (scanId: number) => {
    if (!token) return;
    setDeletingId(scanId);
    setError(null);
    try {
      await deleteScanHistoryApi(scanId, token);
      setScans((previous) => previous.filter((scan) => scan.id !== scanId));
      setConfirmId(null);
    } catch (deleteError) {
      setError(
        deleteError instanceof ApiError
          ? language === "hi"
            ? deleteError.messageHi
            : deleteError.message
          : t.historyError
      );
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return "—";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat(language === "hi" ? "hi-IN" : "en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  };

  const qualityLabel = (scan: ScanHistoryItem) => {
    const value = scan.quality_result.toLowerCase();
    if (value.includes("fresh")) return t.fresh;
    if (value.includes("rotten") || value.includes("spoiled")) return t.rotten;
    return t.uncertain;
  };

  const qualityClass = (scan: ScanHistoryItem) => {
    const value = scan.quality_result.toLowerCase();
    if (value.includes("fresh")) return "fresh";
    if (value.includes("rotten") || value.includes("spoiled")) return "rotten";
    return "uncertain";
  };

  if (!authLoading && !isAuthenticated) {
    return (
      <section className="mt-8 rounded-3xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-950/60 text-slate-400">
              <History className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-white">
                {t.historySignInTitle}
              </h3>
              <p className="mt-0.5 max-w-xl text-[11px] leading-relaxed text-slate-500">
                {t.historySignInBody}
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-800 bg-emerald-950/50 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-900/50"
          >
            <LogIn className="h-3.5 w-3.5" />
            {t.historySignInCta}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-8 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/60 shadow-xl shadow-black/20">
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-900 bg-emerald-950/50 text-emerald-400">
            <History className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-white">{t.historyTitle}</h3>
            <p className="text-[11px] text-slate-500">
              {t.historySignedIn}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchScans()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 transition hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          {t.historyRefresh}
        </button>
      </div>

      {error && (
        <div className="flex flex-col gap-2 border-b border-rose-900/50 bg-rose-950/20 px-5 py-3 text-xs text-rose-300 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void fetchScans()}
            className="self-start rounded-lg border border-rose-800 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/40 sm:self-auto"
          >
            {t.historyRetry}
          </button>
        </div>
      )}

      {loading && scans.length === 0 ? (
        <div className="space-y-2 p-5 sm:p-6">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="flex animate-pulse items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/30 p-3"
            >
              <div className="h-9 w-9 rounded-lg bg-slate-800" />
              <div className="flex-1 space-y-1.5">
                <div className="h-2.5 w-1/3 rounded bg-slate-800" />
                <div className="h-2 w-1/5 rounded bg-slate-800" />
              </div>
              <div className="h-2.5 w-16 rounded bg-slate-800" />
            </div>
          ))}
        </div>
      ) : scans.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <History className="h-8 w-8 text-slate-600" />
          <p className="text-xs text-slate-500">{t.historyEmpty}</p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/40 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5 font-semibold">{t.historyFood}</th>
                  <th className="px-3 py-2.5 font-semibold">{t.historyAge}</th>
                  <th className="px-3 py-2.5 font-semibold">
                    {t.historyVerdict}
                  </th>
                  <th className="px-3 py-2.5 font-semibold">{t.historyScore}</th>
                  <th className="px-3 py-2.5 font-semibold">
                    {t.historyCalories}
                  </th>
                  <th className="px-3 py-2.5 font-semibold">{t.historyDate}</th>
                  <th className="px-5 py-2.5 text-right font-semibold">
                    {t.historyDelete}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {scans.map((scan) => {
                  const kind = qualityClass(scan);
                  return (
                    <tr
                      key={scan.id}
                      className="transition-colors hover:bg-slate-800/30"
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          {scan.image_url ? (
                            <img
                              src={scan.image_url}
                              alt=""
                              className="h-9 w-9 rounded-lg border border-slate-700 object-cover"
                            />
                          ) : (
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-900 bg-emerald-950/50 text-sm">
                              🍲
                            </span>
                          )}
                          <span className="font-semibold text-slate-200">
                            {scan.food_name || "—"}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950/50 px-2 py-0.5 text-[10px] text-slate-300">
                          <span aria-hidden>
                            {ageIcon(scan.target_age_group)}
                          </span>
                          {scan.target_age_group || "Adult"}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            kind === "fresh"
                              ? "border-emerald-900 bg-emerald-950/50 text-emerald-300"
                              : kind === "rotten"
                              ? "border-rose-900 bg-rose-950/50 text-rose-300"
                              : "border-amber-900 bg-amber-950/50 text-amber-300"
                          }`}
                        >
                          {qualityLabel(scan)}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-300">
                        {Math.round(scan.quality_score)}
                      </td>
                      <td className="px-3 py-3 text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Flame className="h-3 w-3 text-amber-400" />
                          {Math.round(scan.calories)} kcal
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-slate-500" />
                          {formatDate(scan.timestamp)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        {confirmId === scan.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDelete(scan.id)}
                              disabled={deletingId === scan.id}
                              className="rounded-md border border-rose-800 bg-rose-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 disabled:opacity-50"
                            >
                              {deletingId === scan.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                t.historyDeleteConfirm
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmId(null)}
                              className="rounded-md border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-400"
                            >
                              {t.historyCancel}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmId(scan.id)}
                            aria-label={`${t.historyDelete}: ${scan.food_name}`}
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-950/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="divide-y divide-slate-800/70 md:hidden">
            {scans.map((scan) => {
              const kind = qualityClass(scan);
              return (
                <div key={scan.id} className="p-4">
                  <div className="flex items-start gap-3">
                    {scan.image_url ? (
                      <img
                        src={scan.image_url}
                        alt=""
                        className="h-12 w-12 rounded-xl border border-slate-700 object-cover"
                      />
                    ) : (
                      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-900 bg-emerald-950/50 text-lg">
                        🍲
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-slate-200">
                          {scan.food_name || "—"}
                        </p>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            kind === "fresh"
                              ? "border-emerald-900 bg-emerald-950/50 text-emerald-300"
                              : kind === "rotten"
                              ? "border-rose-900 bg-rose-950/50 text-rose-300"
                              : "border-amber-900 bg-amber-950/50 text-amber-300"
                          }`}
                        >
                          {qualityLabel(scan)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                        <span>
                          {ageIcon(scan.target_age_group)}{" "}
                          {scan.target_age_group}
                        </span>
                        <span>{formatDate(scan.timestamp)}</span>
                        <span>{Math.round(scan.calories)} kcal</span>
                        <span>score {Math.round(scan.quality_score)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex justify-end">
                    {confirmId === scan.id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDelete(scan.id)}
                          disabled={deletingId === scan.id}
                          className="rounded-md border border-rose-800 bg-rose-950/50 px-2 py-1 text-[10px] font-semibold text-rose-300 disabled:opacity-50"
                        >
                          {deletingId === scan.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            t.historyDeleteConfirm
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId(null)}
                          className="rounded-md border border-slate-700 px-2 py-1 text-[10px] text-slate-400"
                        >
                          {t.historyCancel}
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmId(scan.id)}
                        aria-label={`${t.historyDelete}: ${scan.food_name}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] text-slate-500 hover:bg-rose-950/40 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        {t.historyDelete}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
