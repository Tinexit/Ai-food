"use client";
import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import Link from "next/link";
import { z } from "zod";
import { client, configured } from "@/lib/client";
import { useUI } from "./Shell";
import { Pixel } from "./Pixel";
export const providers = {
  google: process.env.NEXT_PUBLIC_GOOGLE_ENABLED === "true",
  sms: process.env.NEXT_PUBLIC_PHONE_ENABLED === "true",
};
export function Auth({ mode }: { mode: string }) {
  const { t, user, loading } = useUI();
  const {
    register,
    handleSubmit,
    control,
    formState: { isSubmitting },
  } = useForm<{ email: string; password: string; phone: string; code: string }>(
    { defaultValues: { phone: "+91" } },
  );
  const [sms, phoneMode] = useState(mode === "verify"),
    [sent, send] = useState(false),
    [wait, tick] = useState(0),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const signup = mode === "signup",
    reset = mode === "reset",
    recover = mode === "recover";
  const router = useRouter(),
    phone = useWatch({ control, name: "phone" });
  useEffect(() => {
    if (!wait) return;
    const id = setTimeout(() => tick(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const callbackError = useSearchParams().get("error");
  const submit = handleSubmit(async (v) => {
    fail("");
    say("");
    try {
      const db = client(),
        callback = location.origin + "/auth/callback";
      if (sms) {
        const number = v.phone.replace(/[ ()-]/g, "");
        if (!/^\+[1-9]\d{7,14}$/.test(number))
          throw Error("Use a country code and full mobile number.");
        if (!sent) {
          if (wait) {
            fail("Wait before requesting another code.");
            return;
          }
          const { error } = await db.auth.signInWithOtp({
            phone: number,
            options: { shouldCreateUser: signup },
          });
          if (error) throw error;
          send(true);
          tick(60);
          say("Check your phone for a one-time code.");
          return;
        }
        if (!/^\d{6,10}$/.test(v.code || ""))
          throw Error("Enter the complete one-time code.");
        const { error } = await db.auth.verifyOtp({
          type: "sms",
          phone: number,
          token: v.code,
        });
        if (error) throw error;
      } else if (reset) {
        const { error } = await db.auth.updateUser({ password: v.password });
        if (error) throw error;
      } else {
        if (!z.email().safeParse(v.email).success)
          throw Error("Check your email address.");
        if (recover) {
          const { error } = await db.auth.resetPasswordForEmail(v.email, {
            redirectTo: callback + "?flow=reset",
          });
          if (error) throw error;
          say("If the account exists, open the recovery link in this browser.");
          tick(60);
          return;
        }
        const creds = { email: v.email, password: v.password };
        const { data, error } = signup
          ? await db.auth.signUp({
              ...creds,
              options: { emailRedirectTo: callback },
            })
          : await db.auth.signInWithPassword(creds);
        if (error) throw error;
        if (!data.session) {
          say("Open the verification link in your email in this browser.");
          tick(60);
          return;
        }
      }
      router.replace(signup ? "/onboarding" : "/dashboard");
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not sign in. Retry.");
    }
  });
  async function google() {
    try {
      const { error } = await client().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: location.origin + "/auth/callback" },
      });
      if (error) throw error;
    } catch {
      fail("Could not start Google sign-in. Check provider configuration.");
    }
  }
  return (
    <section className="narrow card stack">
      <Pixel size={56} />
      <h1>
        {t(
          reset
            ? "New password"
            : recover
              ? "Reset password"
              : sent
                ? "Verify code"
                : signup
                  ? "Sign up"
                  : "Sign in",
        )}
      </h1>
      {callbackError === "oauth-state" && !loading && (
        <div className="notice stack" role="status">
          {user ? (
            <>
              {t("This sign-in link expired. You're already signed in.")}
              <Link className="btn" href="/dashboard">
                {t("Continue to dashboard")}
              </Link>
            </>
          ) : (
            t("This sign-in link expired. Start again below.")
          )}
        </div>
      )}
      {signup && (
        <p>
          Accounts are for adults. A guardian can add child and teen profiles
          from Family.
        </p>
      )}
      {!configured ? (
        <div className="notice">
          Supabase sign-in is unconfigured. <Link href="/help">View setup</Link>{" "}
          or <Link href="/scan">scan without an account</Link>.
        </div>
      ) : (
        <>
          {!(reset || recover) && (
            <>
              {providers.google ? (
                <button className="btn outline" onClick={google}>
                  Continue with Google
                </button>
              ) : (
                <small>Google sign-in is unconfigured.</small>
              )}
              {providers.sms ? (
                <button
                  className="chip"
                  onClick={() => {
                    phoneMode(!sms);
                    send(false);
                    fail("");
                  }}
                >
                  {sms ? "Use email" : "Use phone OTP"}
                </button>
              ) : (
                <small>SMS sign-in is unconfigured.</small>
              )}
            </>
          )}
          {sms && !providers.sms && (
            <Link href="/login">Sign in using email</Link>
          )}
          {(!sms || providers.sms) && (
            <form className="stack" onSubmit={submit}>
              {sms ? (
                <>
                  <label>
                    Mobile number
                    <input
                      type="tel"
                      autoComplete="tel"
                      readOnly={sent}
                      required
                      {...register("phone")}
                    />
                  </label>
                  {sent && (
                    <>
                      <label>
                        One-time code
                        <input
                          required
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          {...register("code")}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={!!wait}
                        onClick={async () => {
                          try {
                            const { error } = await client().auth.signInWithOtp(
                              {
                                phone: phone.replace(/[ ()-]/g, ""),
                                options: { shouldCreateUser: signup },
                              },
                            );
                            if (error) throw error;
                            tick(60);
                            say("New code sent.");
                          } catch {
                            fail("Resend failed. Wait a minute and retry.");
                          }
                        }}
                      >
                        Resend code {wait || ""}
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  {!reset && (
                    <label>
                      Email
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        {...register("email")}
                      />
                    </label>
                  )}
                  {!recover && (
                    <label>
                      Password
                      <input
                        type="password"
                        autoComplete={
                          signup || reset ? "new-password" : "current-password"
                        }
                        minLength={signup || reset ? 10 : 1}
                        required
                        {...register("password")}
                      />
                    </label>
                  )}
                </>
              )}
              <button
                className="btn"
                disabled={isSubmitting || (!sms && !!wait)}
              >
                {isSubmitting
                  ? "Connecting…"
                  : sms
                    ? sent
                      ? "Verify code"
                      : "Send OTP"
                    : reset
                      ? "Update password"
                      : recover
                        ? "Send recovery link"
                        : t(signup ? "Sign up" : "Sign in")}{" "}
                {(!sms && wait) || ""}
              </button>
            </form>
          )}
        </>
      )}
      {callbackError === "expired" && (
        <p role="alert">Link expired. Open a new link in this browser.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="between">
        <Link href={signup || recover || reset ? "/login" : "/signup"}>
          {t(signup || recover || reset ? "Sign in" : "Sign up")}
        </Link>
        {!recover && <Link href="/recover">Forgot password?</Link>}
      </div>
    </section>
  );
}
