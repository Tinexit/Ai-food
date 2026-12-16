"use client";
import Link from "next/link";
import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "./Workspace";
import { useUI } from "./Shell";
export default function Barcode() {
  const [code, set] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [live, open] = useState(false),
    { setDraft } = useStore(),
    router = useRouter(),
    { t } = useUI();
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!live) return;
    let done = false,
      stop: (() => void) | undefined;
    import("@zxing/browser")
      .then(async ({ BrowserMultiFormatReader }) => {
        if (done) return;
        const reader = new BrowserMultiFormatReader();
        const ctrl = await reader.decodeFromVideoDevice(
          undefined,
          ref.current!,
          (result) => {
            if (result && !done) {
              set(result.getText());
              open(false);
            }
          },
        );
        stop = () => ctrl.stop();
        if (done) stop();
      })
      .catch(() => {
        if (!done) {
          fail("Camera unavailable. Check permission or type the barcode.");
          open(false);
        }
      });
    return () => {
      done = true;
      stop?.();
    };
  }, [live]);
  return (
    <>
      <h1>{t("Barcode")}</h1>
      <form
        className="card stack"
        onSubmit={async (e) => {
          e.preventDefault();
          open(false);
          wait(true);
          fail("");
          try {
            const res = await fetch(
              "/api/barcode?code=" + encodeURIComponent(code),
            );
            const data = await res.json();
            if (!res.ok) {
              fail(data.message);
              return;
            }
            setDraft({ items: [data] });
            router.push("/results");
          } catch {
            fail("Connection lost. Retry.");
          } finally {
            wait(false);
          }
        }}
      >
        {live && <video ref={ref} autoPlay muted playsInline />}
        <button
          type="button"
          className="chip"
          onClick={() => {
            open(!live);
            fail("");
          }}
        >
          {live ? "Close camera" : "Scan with camera"}
        </button>
        <label>
          Product barcode
          <input
            required
            value={code}
            inputMode="numeric"
            pattern="[0-9]{8}|[0-9]{12,14}"
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button className="btn" disabled={busy}>
          {busy ? "Looking up…" : "Look up product"}
        </button>
        {error && <p role="alert">{error}</p>}
        <Link href="/label">Photograph a nutrition label →</Link>
        <Link href="/explore">Enter manually →</Link>
        <small>
          Product data from{" "}
          <a href="https://world.openfoodfacts.org/">Open Food Facts</a> under
          ODbL. Confirm against the package.
        </small>
      </form>
    </>
  );
}
