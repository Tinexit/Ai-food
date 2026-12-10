"use client";

import { Info, ShieldCheck } from "lucide-react";
import { Language, translations } from "@/lib/translations";

interface FooterProps {
  language: Language;
}

export function Footer({ language }: FooterProps) {
  const t = translations[language];

  return (
    <footer className="mt-16 w-full border-t border-slate-800/80 bg-slate-950/70 py-8 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-col items-center space-y-4 px-4 text-center sm:px-6">
        <div className="flex max-w-2xl items-start gap-3 rounded-2xl border border-amber-900/60 bg-amber-950/15 p-4 text-left text-amber-200/80">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <p className="text-xs leading-relaxed">
            <span className="font-bold text-amber-200">
              {language === "hi" ? "चेतावनी:" : "Disclaimer:"}
            </span>{" "}
            {t.footerDisclaimer}
          </p>
        </div>

        <div className="flex w-full flex-col items-center justify-between gap-2 border-t border-slate-800/70 pt-4 text-[11px] text-slate-500 sm:flex-row">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            <span className="font-semibold text-slate-300">
              {t.appTitle}
            </span>
            <span className="text-slate-700">•</span>
            <span>{t.footerData}</span>
          </div>
          <span className="text-center">{t.footerPowered}</span>
        </div>
      </div>
    </footer>
  );
}
