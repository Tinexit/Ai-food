"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Upload, Camera, RotateCw, ScanLine } from "lucide-react";
import { CameraModal } from "./CameraModal";
import { useUI } from "./Shell";
import { Pixel } from "./Pixel";
import { useStore } from "./Workspace";
import { prepare, jpeg } from "@/lib/image";
import { matchPlate, plate } from "@/lib/nutrition";

export function Scanner({ mode }: { mode: "meal" | "freshness" | "label" }) {
  const router = useRouter(),
    { p, t, user } = useUI(),
    { setDraft } = useStore();
  const [camera, open] = useState(false),
    [photo, set] = useState(""),
    [preview, display] = useState(""),
    [error, fail] = useState(""),
    [busy, stage] = useState(""),
    [produce, choose] = useState(""),
    [external, enable] = useState(false);
  const [angle, rotate] = useState(0),
    [crop, zoom] = useState(0),
    [x, pan] = useState(50),
    [y, tilt] = useState(50);
  const close = useCallback(() => open(false), []);
  const abort = useRef<AbortController | null>(null),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!photo) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const ready = await prepare(await jpeg(photo), angle, crop, x, y);
        if (active) display(ready);
      } catch {
        if (active) fail("Could not preview the photo. Please retake it.");
      }
    }, 90);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [photo, angle, crop, x, y]);
  const fresh = mode === "freshness",
    label = mode === "label",
    cloud = process.env.NEXT_PUBLIC_VISION_ENABLED === "true" && !!user;
  async function load(file?: Blob) {
    if (!file) return;
    fail("");
    stage("Preparing photo…");
    rotate(0);
    zoom(0);
    pan(50);
    tilt(50);
    try {
      const data = await prepare(file);
      display(data);
      set(data);
    } catch {
      fail("Cannot read this image. Try a JPEG, PNG or WebP under 12 MB.");
    } finally {
      stage("");
    }
  }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (!abort.current && e.clipboardData?.files[0])
        void load(e.clipboardData.files[0]);
    };
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("paste", paste);
      abort.current?.abort();
    };
  }, []);
  async function analyze() {
    fail("");
    stage("Applying crop…");
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const ready = await prepare(await jpeg(photo), angle, crop, x, y);
      const params = new URLSearchParams({
        mode,
        provider: external ? "vision" : "local",
      });
      if (produce) params.set("produce", produce);
      stage("Photo prepared · Checking quality and running models…");
      const response = await fetch("/api/analyze?" + params, {
        method: "POST",
        body: await jpeg(ready),
        signal: ctrl.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.code === "no_food_detected") {
          fail(t("Please upload a clear photo of food. Keep faces and other objects out of the frame."));
          return;
        }
        fail(
          (p.lang === "hi" && data.message_hi) ||
            data.message ||
            t("Analysis failed. Try another photo."),
        );
        return;
      }
      stage("Analysis complete · Matching foods…");
      const result = plate.parse(data);
      if (ctrl.signal.aborted) return;
      setDraft({ photo: ready, plate: result, items: matchPlate(result) });
      router.push("/results");
    } catch {
      if (!ctrl.signal.aborted) fail(t("Analysis failed. Try another photo."));
    } finally {
      stage("");
      abort.current = null;
    }
  }
  return (
    <>
      <h1>
        {t(
          fresh
            ? "Freshness check"
            : label
              ? "Nutrition label"
              : "Meal scanner",
        )}
      </h1>
      <div className="row">
        {!fresh && (
          <Link className="chip" href="/freshness">
            {t("Freshness check")}
          </Link>
        )}
        {mode !== "meal" && (
          <Link className="chip" href="/scan">
            {t("Meal scanner")}
          </Link>
        )}
        {!label && (
          <Link className="chip" href="/barcode">
            {t("Barcode")}
          </Link>
        )}
        <Link className="chip" href="/explore">
          {t("Explore foods")}
        </Link>
      </div>
      <div className="split">
        <div
          className="card stack"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy) void load(e.dataTransfer.files[0]);
          }}
        >
          {photo ? (
            <>
              <div
                className={"preview " + (busy ? "scanning" : "")}
                style={{ aspectRatio: "1.35" }}
              >
                <Image
                  src={preview}
                  unoptimized
                  alt="Meal preview"
                  fill
                  style={{ objectFit: "contain" }}
                />
              </div>
              <div className="row">
                <button
                  className="chip"
                  onClick={() => rotate((angle + 90) % 360)}
                >
                  <RotateCw size={19} /> {t("Rotate")}
                </button>
                <button
                  className="chip"
                  onClick={() => {
                    abort.current?.abort();
                    set("");
                    fail("");
                  }}
                >
                  {t("Retake")}
                </button>
              </div>
              <label>
                {t("Crop")} · {crop}%
                <input
                  type="range"
                  max="70"
                  value={crop}
                  onChange={(e) => zoom(+e.target.value)}
                />
              </label>
              {!!crop && (
                <div className="split">
                  <label>
                    Horizontal
                    <input
                      type="range"
                      value={x}
                      onChange={(e) => pan(+e.target.value)}
                    />
                  </label>
                  <label>
                    Vertical
                    <input
                      type="range"
                      value={y}
                      onChange={(e) => tilt(+e.target.value)}
                    />
                  </label>
                </div>
              )}
            </>
          ) : (
            <>
              <button
                className="dropzone"
                disabled={!!busy}
                onClick={() => input.current?.click()}
              >
                <Pixel
                  name={fresh ? "apple" : label ? "book" : "bowl"}
                  size={92}
                />
                <strong>{t("Drop a photo here")}</strong>
                <small>{t("Choose a file or paste an image")}</small>
              </button>
              <input
                hidden
                type="file"
                ref={input}
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/bmp"
                onChange={(e) => {
                  void load(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="actions">
                <button className="btn" onClick={() => input.current?.click()}>
                  <Upload size={20} />
                  {t("Upload photo")}
                </button>
                <button className="btn outline" onClick={() => open(true)}>
                  <Camera size={20} />
                  {t("Camera")}
                </button>
              </div>
            </>
          )}
          {busy && (
            <div role="status">
              <p>{t(busy)}</p>
              {busy !== "Preparing photo…" && (
                <button onClick={() => abort.current?.abort()}>
                  {t("Cancel")}
                </button>
              )}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="stack">
          <section className="card stack">
            <h2>
              {t(
                fresh
                  ? "One fruit at a time"
                  : label
                    ? "Check the label"
                    : "A clear view",
              )}
            </h2>
            {fresh ? (
              <>
                <p>
                  {t(
                    "Use a close-up of one raw fruit. Never use a cooked meal.",
                  )}
                </p>
                <label>
                  {t("I photographed")}
                  <select
                    value={produce}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">{t("Choose fruit")}</option>
                    {["apple", "banana", "orange"].map((f) => (
                      <option key={f} value={f}>
                        {t(f)}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  {t(
                    "A photo cannot establish food safety or detect invisible pathogens, toxins or undeclared allergens.",
                  )}
                </p>
              </>
            ) : (
              <>
                <p>
                  {label
                    ? "Capture a flat, readable per-100 g label. Confirm every number before saving."
                    : t(
                        "Photograph the whole plate in good light. The local model looks for rice, roti, dal, egg, tomato and vegetables. Review every suggestion.",
                      )}
                </p>
                {cloud ? (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={external}
                      onChange={(e) => enable(e.target.checked)}
                    />
                    Send this photo to the configured external vision service
                    for {label ? "label transcription" : "broader recognition"}.
                  </label>
                ) : (
                  <small>
                    {user
                      ? "Enhanced vision is unconfigured."
                      : "External vision requires sign-in and setup."}
                  </small>
                )}
              </>
            )}
            {photo && (
              <button
                className="btn"
                disabled={!!busy || (fresh && !produce) || (label && !external)}
                onClick={analyze}
              >
                <ScanLine />
                {t("Analyze photo")}
              </button>
            )}
            <Link href="/explore">{t("Add food manually")} →</Link>
          </section>
          {fresh && !photo && (
            <button
              className="card row"
              onClick={async () => {
                try {
                  choose("apple");
                  await load(
                    await (await fetch("/samples/fresh_apple.jpg")).blob(),
                  );
                } catch {
                  fail("Sample unavailable.");
                }
              }}
            >
              <Pixel name="apple" />
              {t("Try a sample apple")}
            </button>
          )}
        </div>
      </div>
      <CameraModal
        language={p.lang}
        isOpen={camera}
        onClose={close}
        onCapture={(b) => {
          open(false);
          void load(b);
        }}
      />
    </>
  );
}
