"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Globe,
  Heart,
  LogOut,
  PlusCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Language, translations } from "@/lib/translations";
import { useAuth } from "@/context/AuthContext";

interface HeaderProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  isInspecting?: boolean;
  onNewScan?: () => void;
  showNewScanButton?: boolean;
}

const ageIcon = (age: string) => {
  if (age === "Child") return "👶";
  if (age === "Elderly") return "👴";
  return "🧑";
};

export function Header({
  language,
  onLanguageChange,
  isInspecting = false,
  onNewScan,
  showNewScanButton = false,
}: HeaderProps) {
  const t = translations[language];
  const { user, isAuthenticated, logout, selectedAgeGroup } = useAuth();
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
        <Link
          href="/"
          className="group flex min-w-0 shrink items-center gap-2.5"
          aria-label={t.appTitle}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 text-white shadow-lg shadow-emerald-500/20 transition-transform group-hover:scale-105">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <span className="truncate whitespace-nowrap text-base font-black tracking-tight text-white sm:text-lg">
            NutriLens <span className="text-emerald-400">AI</span>
          </span>
          <span className="hidden items-center gap-1 whitespace-nowrap rounded-full border border-emerald-800/80 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 xl:inline-flex">
            <Sparkles className="h-3 w-3" />
            {t.brandBadge}
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {showNewScanButton && onNewScan && (
            <>
              <button
                type="button"
                onClick={onNewScan}
                disabled={isInspecting}
                aria-label={t.newScan}
                title={t.newScan}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-700/60 bg-emerald-950/60 text-emerald-300 transition hover:bg-emerald-900/50 disabled:opacity-50 lg:hidden"
              >
                <PlusCircle className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNewScan}
                disabled={isInspecting}
                className="hidden items-center gap-1.5 rounded-xl border border-emerald-700/60 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-900/50 disabled:opacity-50 lg:inline-flex"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                {t.newScan}
              </button>
            </>
          )}

          <div
            className="hidden items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 lg:flex"
            title={t.targetAge}
          >
            <span aria-hidden>{ageIcon(selectedAgeGroup)}</span>
            <span className="whitespace-nowrap font-semibold">
              {selectedAgeGroup} {t.ageMode}
            </span>
          </div>

          <div className="flex items-center rounded-xl border border-slate-800 bg-slate-900 p-0.5">
            <Globe className="ml-1.5 hidden h-3.5 w-3.5 text-slate-500 sm:block" />
            <button
              type="button"
              onClick={() => onLanguageChange("en")}
              aria-pressed={language === "en"}
              className={`rounded-lg px-1.5 py-1 text-[11px] font-semibold transition sm:px-2 ${
                language === "en"
                  ? "bg-slate-800 text-emerald-300 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange("hi")}
              aria-pressed={language === "hi"}
              className={`rounded-lg px-1.5 py-1 text-[11px] font-semibold transition sm:px-2 ${
                language === "hi"
                  ? "bg-slate-800 text-emerald-300 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              हिन्दी
            </button>
          </div>

          <div className="relative" ref={dropdownRef}>
            {isAuthenticated && user ? (
              <>
                <button
                  type="button"
                  onClick={() => setOpen((value) => !value)}
                  aria-expanded={open}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-1.5 pl-2 text-slate-200 transition hover:bg-slate-800"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-xs font-bold uppercase text-white">
                    {user.email.slice(0, 1)}
                  </span>
                  <span className="hidden max-w-[100px] truncate text-xs font-medium sm:inline">
                    {user.email.split("@")[0]}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                </button>

                {open && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-800 bg-slate-900 p-3 shadow-2xl shadow-black/50"
                  >
                    <div className="border-b border-slate-800 p-2 pb-3">
                      <p className="truncate text-xs font-bold text-slate-100">
                        {user.email}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className="inline-flex items-center rounded-md border border-emerald-800 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          {ageIcon(user.default_age_group)}{" "}
                          {user.default_age_group}
                        </span>
                        {user.dietary_preference &&
                          user.dietary_preference !== "None" && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-teal-800 bg-teal-950/60 px-2 py-0.5 text-[10px] font-semibold text-teal-300">
                              <Heart className="h-2.5 w-2.5" />
                              {user.dietary_preference}
                            </span>
                          )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between px-2 py-2 text-xs text-slate-400">
                      <span>{t.targetAge}</span>
                      <span className="font-semibold text-emerald-300">
                        {selectedAgeGroup}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-950/40"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      {t.signOut}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="whitespace-nowrap rounded-xl px-2 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-slate-800 sm:px-3 sm:text-xs"
                >
                  {t.signIn}
                </Link>
                <Link
                  href="/signup"
                  className="hidden items-center whitespace-nowrap rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-md shadow-emerald-500/20 transition hover:from-emerald-500 hover:to-teal-500 sm:inline-flex"
                >
                  {t.signUp}
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
