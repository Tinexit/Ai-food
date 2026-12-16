"use client";
import Link from "next/link";
import { ArrowRight, ScanLine, ChevronRight, Sprout } from "lucide-react";
import { useEffect, useRef } from "react";
import { Pixel } from "@/components/Pixel";
import { useUI } from "@/components/Shell";
export default function Home() {
  const { t } = useUI(),
    frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stop: (() => void) | undefined,
      active = true;
    import("gsap").then(({ gsap }) => {
      if (!active) return;
      const media = gsap.matchMedia();
      media.add(
        "(prefers-reduced-motion: no-preference)",
        () => {
          gsap.to(".beam", {
            yPercent: 0,
            top: "92%",
            repeat: 3,
            yoyo: true,
            ease: "sine.inOut",
            duration: 1.2,
          });
        },
        frame,
      );
      stop = () => media.revert();
    });
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  const cards = [
    [
      "bowl",
      "scan",
      "Meal scanner",
      "Identify foods and adjust your portions.",
    ],
    [
      "apple",
      "freshness",
      "Freshness check",
      "Look for visible signs of spoilage.",
    ],
    ["book", "diary", "Food diary", "Log your meals and revisit favourites."],
    ["water", "hydration", "Hydration", "Track each glass throughout the day."],
  ] as const;
  return (
    <>
      <section className="landscape">
        <div className="scenery" aria-hidden="true">
          <div ref={frame} className="brackets">
            <i />
            <i />
            <i />
            <i />
            <span className="beam" />
          </div>
        </div>
        <div className="wrap intro">
          <div className="eyebrow">
            <Sprout size={18} />
            {t("AI food & nutrition companion")}
          </div>
          <h1>
            {t("Snap.")}
            <br />
            {t("Understand.")}
            <br />
            <em>{t("Eat Better.")}</em>
            <Pixel name="heart" size={37} />
          </h1>
          <p>
            {t(
              "Scan your plate, check freshness, and track nutrition with a little help from AI.",
            )}
          </p>
          <div className="actions">
            <Link className="btn" href="/scan">
              <ScanLine />
              {t("Scan food")}
            </Link>
            <Link href="/explore" className="btn outline">
              {t("Explore foods")}
              <ArrowRight size={19} />
            </Link>
          </div>
        </div>
      </section>
      <section className="wrap toolkit" id="tools">
        <div className="between">
          <h2>{t("Your wellness toolkit")}</h2>
          <Link href="/dashboard">
            {t("Open dashboard")} <ArrowRight size={18} />
          </Link>
        </div>
        <div className="tools">
          {cards.map(([sprite, url, title, copy]) => (
            <Link key={url} href={"/" + url} className={"tool " + sprite}>
              <Pixel name={sprite} size={60} />
              <ChevronRight className="chev" size={21} />
              <h3>{t(title)}</h3>
              <p>{t(copy)}</p>
            </Link>
          ))}
        </div>
      </section>
      <section id="how" className="wrap section">
        <h2>{t("How it works")}</h2>
        <div className="columns">
          {[
            "Take a clear photo or find a food by name.",
            "Correct the suggestions and weigh each serving.",
            "Review the sources before adding a meal to your diary.",
          ].map((s, i) => (
            <div key={s} className="row">
              <strong className="step">{i + 1}</strong>
              {t(s)}
            </div>
          ))}
        </div>
      </section>
      <footer>
        <div className="wrap between">
          <Link href="/about">NutriLens AI · {t("Research")}</Link>
          <Link href="/help">{t("Help")}</Link>
          <Link href="/privacy">{t("Privacy")}</Link>
        </div>
      </footer>
    </>
  );
}
