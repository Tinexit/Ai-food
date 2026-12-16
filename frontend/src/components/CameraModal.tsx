"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Loader2,
  LockKeyhole,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
} from "lucide-react";
import { translations } from "@/lib/translations";

interface CameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (blob: Blob) => void;
  language: "hi" | "kn" | "en";
}

type CameraState = "starting" | "live" | "captured" | "error";
type CameraError =
  "permission" | "insecure" | "notfound" | "busy" | "timeout" | "unsupported";

export function CameraModal({
  isOpen,
  onClose,
  onCapture,
  language,
}: CameraModalProps) {
  const t =
    language === "kn"
      ? {
          cameraTitle: "ಕ್ಯಾಮೆರಾ",
          cameraStarting: "ಪ್ರಾರಂಭವಾಗುತ್ತಿದೆ…",
          cameraPermissionTitle: "ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ",
          cameraPermissionBody: "ಕ್ಯಾಮೆರಾ ಪ್ರವೇಶಕ್ಕೆ ಅನುಮತಿಸಿ.",
          cameraInsecureTitle: "ಸುರಕ್ಷಿತ ಸಂಪರ್ಕ ಬಳಸಿ",
          cameraInsecureBody: "HTTPS ಅಗತ್ಯ.",
          cameraNotFoundTitle: "ಕ್ಯಾಮೆರಾ ಸಿಗಲಿಲ್ಲ",
          cameraNotFoundBody: "ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
          cameraBusyTitle: "ಕ್ಯಾಮೆರಾ ಬಳಕೆಯಲ್ಲಿದೆ",
          cameraBusyBody: "ಇತರ ಅಪ್ಲಿಕೇಶನ್ ಮುಚ್ಚಿ.",
          cameraTimeoutTitle: "ಸಮಯ ಮೀರಿದೆ",
          cameraTimeoutBody: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
          cameraRetry: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
          cameraFlip: "ಕ್ಯಾಮೆರಾ ಬದಲಿಸಿ",
          cameraCapture: "ಚಿತ್ರ ತೆಗೆಯಿರಿ",
          cameraUse: "ಬಳಸಿ",
          cameraRetake: "ಮತ್ತೆ ತೆಗೆಯಿರಿ",
          cameraFraming: "ತಟ್ಟೆಯನ್ನು ಮಧ್ಯದಲ್ಲಿಡಿ",
          cameraTipsTitle: "ಸಲಹೆಗಳು",
          cameraTip1: "ಬೆಳಕು ಬಳಸಿ",
          cameraTip2: "ಸ್ಥಿರವಾಗಿಡಿ",
          cameraTip3: "ಹತ್ತಿರ ತನ್ನಿ",
          close: "ಮುಚ್ಚಿ",
        }
      : translations[language];
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const capturedUrlRef = useRef<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const startTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);

  const [state, setState] = useState<CameraState>("starting");
  const [errorCode, setErrorCode] = useState<CameraError | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">(
    "environment",
  );
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearStartTimer = useCallback(() => {
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
  }, []);

  const clearCaptured = useCallback(() => {
    if (capturedUrlRef.current) {
      URL.revokeObjectURL(capturedUrlRef.current);
      capturedUrlRef.current = null;
    }
    setCapturedUrl(null);
    setCapturedBlob(null);
  }, []);

  const startCamera = useCallback(async () => {
    const attempt = ++attemptRef.current;
    clearStartTimer();
    setErrorCode(null);
    setState("starting");
    stopStream();

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setErrorCode(
        typeof window !== "undefined" && !window.isSecureContext
          ? "insecure"
          : "unsupported",
      );
      setState("error");
      return;
    }

    if (
      typeof window !== "undefined" &&
      !window.isSecureContext &&
      !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
    ) {
      setErrorCode("insecure");
      setState("error");
      return;
    }

    startTimerRef.current = window.setTimeout(() => {
      if (attempt !== attemptRef.current) return;
      startTimerRef.current = null;
      setErrorCode("timeout");
      setState("error");
    }, 8000);

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (error) {
        if (attempt !== attemptRef.current) return;
        // Some desktop cameras reject facingMode constraints. Fall back once.
        if (
          error instanceof DOMException &&
          (error.name === "OverconstrainedError" ||
            error.name === "ConstraintNotSatisfiedError")
        ) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } else {
          throw error;
        }
      }

      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      clearStartTimer();
      setState("live");
    } catch (error) {
      if (attempt !== attemptRef.current) return;
      clearStartTimer();
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setErrorCode("permission");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setErrorCode("notfound");
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        setErrorCode("busy");
      } else {
        setErrorCode("unsupported");
      }
      setState("error");
    }
  }, [facingMode, stopStream, clearStartTimer]);

  useEffect(() => {
    if (!isOpen) {
      attemptRef.current += 1;
      stopStream();
      clearStartTimer();
      const frame = requestAnimationFrame(clearCaptured);
      return () => cancelAnimationFrame(frame);
    }
    const frame = requestAnimationFrame(() => void startCamera());
    return () => {
      cancelAnimationFrame(frame);
      stopStream();
      clearStartTimer();
      attemptRef.current += 1;
    };
  }, [isOpen, startCamera, stopStream, clearCaptured, clearStartTimer]);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      const buttons = dialog?.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      );
      if (!buttons?.length) return;
      const first = buttons[0],
        last = buttons[buttons.length - 1];
      if (
        event.shiftKey &&
        [dialog, first].includes(document.activeElement as HTMLButtonElement)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    dialogRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        stopStream();
        clearCaptured();
        const url = URL.createObjectURL(blob);
        capturedUrlRef.current = url;
        setCapturedUrl(url);
        setCapturedBlob(blob);
        setState("captured");
      },
      "image/jpeg",
      0.92,
    );
  };

  const handleUse = () => {
    if (!capturedBlob) return;
    onCapture(capturedBlob);
    onClose();
  };

  const handleRetake = () => {
    clearCaptured();
    void startCamera();
  };

  const errorCopy: Record<CameraError, { title: string; body: string }> = {
    permission: {
      title: t.cameraPermissionTitle,
      body: t.cameraPermissionBody,
    },
    insecure: {
      title: t.cameraInsecureTitle,
      body: t.cameraInsecureBody,
    },
    notfound: {
      title: t.cameraNotFoundTitle,
      body: t.cameraNotFoundBody,
    },
    busy: { title: t.cameraBusyTitle, body: t.cameraBusyBody },
    timeout: { title: t.cameraTimeoutTitle, body: t.cameraTimeoutBody },
    unsupported: {
      title: t.cameraNotFoundTitle,
      body: t.cameraNotFoundBody,
    },
  };

  if (!isOpen) return null;

  const isMirrored = facingMode === "user";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-md sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="camera-title"
        tabIndex={-1}
        className="max-h-[95vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/60 outline-none"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Camera className="h-4 w-4 text-emerald-400" />
            <span id="camera-title">{t.cameraTitle}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setFacingMode((value) =>
                  value === "user" ? "environment" : "user",
                )
              }
              aria-label={t.cameraFlip}
              title={t.cameraFlip}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${
              isMirrored ? "-scale-x-100" : ""
            } ${state === "live" ? "opacity-100" : "opacity-0"}`}
          />

          {state === "captured" && capturedUrl && (
            <Image
              fill
              unoptimized
              src={capturedUrl}
              alt={t.cameraTitle}
              className="absolute inset-0 h-full w-full object-contain"
            />
          )}

          {state === "starting" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-300">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
              <p className="text-xs">{t.cameraStarting}</p>
            </div>
          )}

          {state === "error" && errorCode && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              {errorCode === "permission" || errorCode === "insecure" ? (
                <LockKeyhole className="h-10 w-10 text-amber-400" />
              ) : errorCode === "busy" ? (
                <ShieldAlert className="h-10 w-10 text-amber-400" />
              ) : (
                <AlertTriangle className="h-10 w-10 text-rose-400" />
              )}
              <h3 className="text-sm font-bold text-white">
                {errorCopy[errorCode].title}
              </h3>
              <p className="max-w-sm text-xs leading-relaxed text-slate-400">
                {errorCopy[errorCode].body}
              </p>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="mt-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
              >
                {t.cameraRetry}
              </button>
            </div>
          )}

          {state === "live" && (
            <div className="pointer-events-none absolute inset-6 sm:inset-8">
              <div className="relative h-full w-full rounded-2xl border-2 border-emerald-400/40">
                <span className="absolute -left-0.5 -top-0.5 h-5 w-5 rounded-tl-lg border-l-2 border-t-2 border-emerald-400" />
                <span className="absolute -right-0.5 -top-0.5 h-5 w-5 rounded-tr-lg border-r-2 border-t-2 border-emerald-400" />
                <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-emerald-400" />
                <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-br-lg border-b-2 border-r-2 border-emerald-400" />
                <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/70 px-3 py-1 text-[10px] font-medium tracking-wide text-emerald-300">
                  {t.cameraFraming}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-3 border-t border-slate-800 p-4">
          {state === "error" ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
            >
              {t.close}
            </button>
          ) : state === "captured" ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                {t.cameraRetake}
              </button>
              <button
                type="button"
                onClick={handleUse}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-500"
              >
                <Check className="h-4 w-4" />
                {t.cameraUse}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleCapture}
              disabled={state !== "live"}
              className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-6 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="h-3 w-3 rounded-full bg-slate-950" />
              {t.cameraCapture}
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-slate-800 px-4 py-3">
          <p className="col-span-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {t.cameraTipsTitle}
          </p>
          {[t.cameraTip1, t.cameraTip2, t.cameraTip3].map((tip) => (
            <p key={tip} className="text-[11px] leading-snug text-slate-400">
              {tip}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
