"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Sun,
  Moon,
  Globe,
  ChevronDown,
  Menu,
  X,
  House,
  BookOpen,
  ScanLine,
  ChartColumn,
  UserRound,
  CalendarDays,
  Droplet,
  History,
  Apple,
  ScanBarcode,
  Bookmark,
  Users,
  Settings,
  CircleHelp,
  ChartSpline,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Pixel } from "./Pixel";
import { translate, type Lang } from "@/lib/locale";
import { client, configured } from "@/lib/client";
import type { User } from "@supabase/supabase-js";
import { Workspace } from "./Workspace";
type Pref = {
  lang: Lang;
  dark: boolean;
  large: boolean;
  contrast: boolean;
  simple: boolean;
  motion: boolean;
};
const initial: Pref = {
  lang: "en",
  dark: false,
  large: false,
  contrast: false,
  simple: false,
  motion: true,
};
const UI = createContext<{
  user: User | null;
  loading: boolean;
  p: Pref;
  update: (v: Partial<Pref>) => void;
  t: (s: string) => string;
}>({ user: null, loading: true, p: initial, update: () => {}, t: (s) => s });
export const useUI = () => useContext(UI);
const routes = [
  ["dashboard", "Home", House],
  ["diary", "Diary", BookOpen],
  ["scan", "Scan", ScanLine],
  ["insights", "Insights", ChartColumn],
  ["settings", "Profile", UserRound],
  ["freshness", "Freshness check", Apple],
  ["barcode", "Barcode", ScanBarcode],
  ["explore", "Explore foods", Search],
  ["planner", "Planner", CalendarDays],
  ["hydration", "Hydration", Droplet],
  ["progress", "Progress", ChartSpline],
  ["history", "History", History],
  ["saved", "Saved", Bookmark],
  ["family", "Family", Users],
  ["privacy", "Privacy", ShieldCheck],
  ["help", "Help", CircleHelp],
] as const;
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    [p, set] = useState(initial),
    [menu, toggle] = useState(false),
    [query] = useState(() => new QueryClient()),
    [user, identify] = useState<User | null>(null),
    [loading, wait] = useState(configured);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const pref = localStorage.getItem("nl-display");
        if (pref) set({ ...initial, ...JSON.parse(pref) });
      } catch {}
    });
    if (!configured) return () => cancelAnimationFrame(frame);
    const { data } = client().auth.onAuthStateChange((_, session) => {
      identify(session?.user ?? null);
      wait(false);
    });
    return () => {
      cancelAnimationFrame(frame);
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = p.lang;
    document.documentElement.className = Object.entries(p)
      .filter(([, v]) => v === true)
      .map(([k]) => k)
      .join(" ");
  }, [p]);
  function update(v: Partial<Pref>) {
    const prefs = { ...p, ...v };
    set(prefs);
    try {
      localStorage.setItem("nl-display", JSON.stringify(prefs));
    } catch {}
  }
  const t = (s: string) => translate(p.lang, s);
  const brand = (
    <Link href="/" className="brand">
      <Pixel size={44} />
      NutriLens <span>AI</span>
    </Link>
  );
  const controls = (
    <div className="row controls">
      <label className="language">
        <Globe size={18} />
        {p.lang.toUpperCase()}
        <ChevronDown size={14} />
        <select
          aria-label={t("Language")}
          value={p.lang}
          onChange={(e) => update({ lang: e.target.value as Lang })}
        >
          <option value="en">English</option>
          <option value="hi">हिंदी</option>
          <option value="kn">ಕನ್ನಡ</option>
        </select>
      </label>
      <button
        className="icon"
        aria-label={p.dark ? "Light mode" : "Dark mode"}
        onClick={() => update({ dark: !p.dark })}
      >
        {p.dark ? <Sun /> : <Moon />}
      </button>
    </div>
  );
  const publicPage = [
    "/",
    "/login",
    "/signup",
    "/recover",
    "/verify",
    "/reset",
    "/about",
    "/help",
  ].includes(path);
  const links = routes.map(([url, name, I]) => (
    <Link
      key={url}
      href={"/" + url}
      aria-current={path === "/" + url ? "page" : undefined}
      onClick={() => toggle(false)}
    >
      <I size={20} />
      {t(name)}
    </Link>
  ));
  const nav = (
    <>
      <Link href="/#tools">{t("Tools")}</Link>
      <Link href="/#how">{t("How it works")}</Link>
      <Link href="/about">{t("Research")}</Link>
      <Link href="/help">{t("Help")}</Link>
    </>
  );
  const auth = user ? (
    <Link href="/dashboard" className="btn">
      {t("Dashboard")}
    </Link>
  ) : (
    <>
      <Link href="/login">{t("Sign in")}</Link>
      <Link href="/signup" className="btn">
        {t("Get started")}
      </Link>
    </>
  );
  const burger = (
    <button
      className="icon burger"
      aria-expanded={menu}
      aria-label="Menu"
      onClick={() => toggle(!menu)}
    >
      {menu ? <X /> : <Menu />}
    </button>
  );
  return (
    <UI.Provider value={{ p, t, user, loading, update }}>
      <QueryClientProvider client={query}>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className={publicPage ? "" : "apphead"}>
          <div className="wrap between">
            {brand}
            {publicPage && <nav>{nav}</nav>}
            <div className="row">
              {controls}
              {publicPage && <div className="row account">{auth}</div>}
              {burger}
            </div>
          </div>
        </header>
        {menu && (
          <nav className="drawer" onClick={() => toggle(false)}>
            {publicPage && (
              <>
                {nav}
                {auth}
              </>
            )}
            {links}
          </nav>
        )}
        <Workspace key={user?.id ?? "guest"}>
          {publicPage ? (
            <main id="main">{children}</main>
          ) : (
            <div className="appgrid">
              <aside>
                {brand}
                <nav>
                  {links.slice(0, 4)}
                  {links.slice(5, 14)}
                  <Link
                    href="/settings"
                    aria-current={path === "/settings" ? "page" : undefined}
                  >
                    <Settings size={20} />
                    {t("Settings")}
                  </Link>
                  {links.slice(14)}
                </nav>
              </aside>
              <main id="main" className="workspace">
                <div className="between topbar">
                  <Link href="/settings" className="row">
                    <Pixel size={33} />
                    {user ? t("Profile") : t("Settings")}
                  </Link>
                  {controls}
                </div>
                {loading ? (
                  <div role="status" className="skeleton">
                    Loading…
                  </div>
                ) : (
                  <div key={path} className="enter">
                    {children}
                  </div>
                )}
              </main>
              <nav className="bottom">{links.slice(0, 5)}</nav>
            </div>
          )}
        </Workspace>
      </QueryClientProvider>
    </UI.Provider>
  );
}
