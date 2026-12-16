"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { motion, useReducedMotion } from "framer-motion";
import { Pixel } from "./Pixel";
import { useUI } from "./Shell";
import { useStore, type Prefs, type Profile } from "./Workspace";
import { providers } from "./Auth";
import { client } from "@/lib/client";
import { adult, dateKey } from "@/lib/nutrition";
import type { Lang } from "@/lib/locale";

type Fields = Prefs & {
  name: string;
  age_group: string;
  metrics: boolean;
  kcal?: number;
  protein?: number;
  consent: boolean;
};
function Editor({
  family = false,
  profile,
  onboard = false,
}: {
  family?: boolean;
  profile?: Profile;
  onboard?: boolean;
}) {
  const { user, p, update, t } = useUI(),
    { refresh, rows, save, message } = useStore();
  const goal = rows("nutrition_goals")[0],
    reduce = useReducedMotion();
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<Fields>({
    defaultValues: {
      name: profile?.name,
      age_group: profile?.age_group || (family ? "child" : "adult"),
      lang: p.lang,
      ...profile?.preferences,
      metrics: !!(profile?.preferences.height || profile?.preferences.weight),
      kcal: goal?.details.kcal,
      protein: goal?.details.protein,
    },
  });
  const [step, set] = useState(0),
    [error, fail] = useState("");
  const router = useRouter(),
    age = useWatch({ control, name: "age_group" }),
    grown = adult(age),
    metrics = useWatch({ control, name: "metrics" }),
    calorieOptIn = useWatch({ control, name: "calories" });
  const submit = handleSubmit(async (f) => {
    if (onboard && step < 2) {
      set(step + 1);
      return;
    }
    if (!user || !f.name.trim() || !f.consent) {
      fail("Enter a name and review consent.");
      return;
    }
    const pref: Prefs = {
      lang: f.lang,
      diet: f.diet,
      activity: f.activity,
      goal: f.goal,
      allergies: f.allergies,
      cuisine: f.cuisine,
      water: Number(f.water) || undefined,
      interval: Number(f.interval) || undefined,
      badges: f.badges,
      calories: grown && !!f.calories,
    };
    if (grown && f.metrics) {
      pref.weight = Number(f.weight) || undefined;
      pref.height = Number(f.height) || undefined;
    }
    const db = client(),
      values = { name: f.name.trim(), preferences: pref };
    try {
      const result = family
        ? profile
          ? await db
              .from("family_profiles")
              .update(values)
              .eq("id", profile.id)
              .select()
              .single()
          : await db
              .from("family_profiles")
              .insert({ ...values, age_group: age, guardian_confirmed: true })
              .select()
              .single()
        : await db
            .from("profiles")
            .upsert({ ...values, id: user.id, age_group: age })
            .select()
            .single();
      if (result.error) throw result.error;
      const consent = await db
        .from("consent_records")
        .insert({
          purpose: family ? "managed-profile-v1" : "wellness-v1",
          granted: true,
          family_id: family ? result.data.id : null,
        });
      if (consent.error) throw consent.error;
      if (!family && profile) {
        const details = {
          kcal: (pref.calories && Number(f.kcal)) || undefined,
          protein: Number(f.protein) || undefined,
        };
        if (
          (details.kcal || details.protein || goal) &&
          !(await save(
            "nutrition_goals",
            { title: "Optional targets", day: dateKey(), details },
            goal?.id,
          ))
        ) {
          fail("Profile saved but targets could not be updated.");
          return;
        }
      }
      await refresh();
      if (!family || profile)
        update({
          lang: f.lang as Lang,
          large: age === "elder" || p.large,
          simple: !grown || p.simple,
        });
      if (onboard) router.replace("/dashboard");
      else {
        if (!profile) reset();
        fail("");
        message("Profile saved");
      }
    } catch {
      fail("Unable to save all changes. Check the connection and retry.");
    }
  });
  return (
    <form className="card stack" onSubmit={submit}>
      {onboard && (
        <motion.div
          className="row"
          key={step}
          initial={reduce || !p.motion ? false : { x: -12 }}
          animate={{ x: 0 }}
        >
          <Pixel
            name={(["nori", "carrot", "water"] as const)[step]}
            size={68}
          />
          <h2>
            {["Meet Nori", "Food preferences", "Daily habits"][step]} ·{" "}
            {step + 1}/3
          </h2>
        </motion.div>
      )}
      {(!onboard || step === 0) && (
        <>
          <label>
            {t("Name")}
            <input {...register("name")} required maxLength={80} />
          </label>
          <label>
            Age group
            <select {...register("age_group")} disabled={family && !!profile}>
              {family && (
                <>
                  <option value="child">Child</option>
                  <option value="teen">Teenager</option>
                </>
              )}
              <option value="adult">Adult (18+)</option>
              <option value="elder">Older adult</option>
            </select>
          </label>
          <label>
            {t("Language")}
            <select {...register("lang")}>
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="kn">ಕನ್ನಡ</option>
            </select>
          </label>
        </>
      )}
      {(!onboard || step === 1) && (
        <>
          <label>
            Dietary preference
            <select {...register("diet")}>
              {[
                "All",
                "Vegetarian",
                "Vegan",
                "Eggetarian",
                "Non-vegetarian",
                "Jain",
                "Other",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Allergies (optional)
            <input {...register("allergies")} maxLength={200} />
          </label>
          <label>
            Preferred cuisine (optional)
            <input {...register("cuisine")} maxLength={80} />
          </label>
        </>
      )}
      {(!onboard || step === 2) && (
        <>
          <label>
            Activity
            <select {...register("activity")}>
              <option>Prefer not to say</option>
              <option>Light</option>
              <option>Moderate</option>
              <option>Active</option>
            </select>
          </label>
          <label>
            Wellness focus
            <select {...register("goal")}>
              <option>Variety</option>
              <option>Hydration</option>
              <option>Regular meals</option>
            </select>
          </label>
          <div className="split">
            <label>
              Optional water goal (ml)
              <input type="number" min="1" {...register("water")} />
            </label>
            <label>
              In-app reminder interval (minutes)
              <input
                type="number"
                min="15"
                max="1440"
                {...register("interval")}
              />
            </label>
          </div>
          <small>
            Leave blank to disable reminders. Keep the app open to receive them.
          </small>
          <label className="check">
            <input type="checkbox" {...register("badges")} />
            Celebrate variety milestones
          </label>
          {grown && (
            <>
              <label className="check">
                <input type="checkbox" {...register("calories")} />
                Show calories
              </label>
              {!family && !onboard && (
                <>
                  <small>
                    Optional personal targets. Use values you have agreed with a
                    qualified professional.{" "}
                    <a href="https://www.nal.usda.gov/human-nutrition-and-food-safety/dri-calculator">
                      USDA reference calculator ↗
                    </a>
                  </small>
                  <div className="split">
                    {calorieOptIn && (
                      <label>
                        Energy target (kcal)
                        <input type="number" min="1" {...register("kcal")} />
                      </label>
                    )}
                    <label>
                      Protein target (g)
                      <input type="number" min="1" {...register("protein")} />
                    </label>
                  </div>
                </>
              )}
              <label className="check">
                <input type="checkbox" {...register("metrics")} />I consent to
                saving height and weight. Disable to remove.
              </label>
              {metrics && (
                <div className="split">
                  <label>
                    Height (cm)
                    <input
                      type="number"
                      min="1"
                      step=".1"
                      {...register("height")}
                    />
                  </label>
                  <label>
                    Weight (kg)
                    <input
                      type="number"
                      min="1"
                      step=".1"
                      {...register("weight")}
                    />
                  </label>
                </div>
              )}
            </>
          )}
          <label className="check">
            <input required type="checkbox" {...register("consent")} />
            {family
              ? "I am an adult guardian or authorized carer with consent to manage and store these details."
              : "I am at least 18 and consent to storing these details for my wellness diary."}
          </label>
          <Link href="/privacy">Privacy and data controls</Link>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {onboard && step > 0 && (
        <button className="chip" type="button" onClick={() => set(step - 1)}>
          Back
        </button>
      )}
      <button className="btn" disabled={isSubmitting}>
        {onboard && step < 2 ? "Continue" : t("Save profile")}
      </button>
    </form>
  );
}
export function Account({ page }: { page: string }) {
  const { user, p, update, t } = useUI(),
    { owner, profile, family, select, refresh, message } = useStore();
  if (page === "onboarding")
    return (
      <div className="narrow">
        <Editor onboard profile={owner} />
      </div>
    );
  if (page === "family")
    return (
      <>
        <h1>{t("Family")}</h1>
        {owner ? (
          <div className="split">
            <section className="card stack">
              <h2>Managed profiles</h2>
              {[owner, ...family].map((f) => (
                <div className="between" key={f.id}>
                  <button
                    className="chip"
                    aria-pressed={profile.id === f.id}
                    onClick={() => {
                      select(f === owner ? "" : f.id);
                      update({
                        lang: (f.preferences.lang as Lang) || "en",
                        simple: !adult(f.age_group),
                        large: f.age_group === "elder",
                      });
                    }}
                  >
                    {f.name}
                  </button>
                  {f !== owner && (
                    <button
                      onClick={async () => {
                        if (
                          !confirm("Delete this profile and all its entries?")
                        )
                          return;
                        const db = client();
                        const { data: scans, error: readError } = await db
                          .from("food_scans")
                          .select("details")
                          .eq("family_id", f.id);
                        if (readError) {
                          message("Unable to list scans.");
                          return;
                        }
                        const paths = scans
                          .map((s) => s.details.photo)
                          .filter(Boolean);
                        if (
                          paths.length &&
                          (await db.storage.from("food-scans").remove(paths))
                            .error
                        ) {
                          message("Unable to remove photos.");
                          return;
                        }
                        const { error } = await db
                          .from("family_profiles")
                          .delete()
                          .eq("id", f.id);
                        if (error) message("Unable to delete.");
                        else {
                          select("");
                          await refresh();
                        }
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <Link href="/settings">Edit selected profile</Link>
            </section>
            <Editor family />
          </div>
        ) : (
          <Link href="/onboarding">Set up your own profile first</Link>
        )}
      </>
    );
  return (
    <>
      <h1>{t("Settings")}</h1>
      <div className="split">
        <div className="stack">
          <section className="card stack">
            <h2>Display</h2>
            {(
              [
                ["simple", "Simple mode"],
                ["large", "Large text"],
                ["contrast", "High contrast"],
                ["dark", "Dark mode"],
                ["motion", "Enable motion"],
              ] as const
            ).map(([key, label]) => (
              <label className="check" key={key}>
                <input
                  type="checkbox"
                  checked={p[key]}
                  onChange={(e) => update({ [key]: e.target.checked })}
                />
                {t(label)}
              </label>
            ))}
          </section>
          <div className="card stack">
            <Link href="/privacy">{t("Privacy")}</Link>
            <Link href="/family">{t("Family")}</Link>
            <Link href="/help">{t("Help")}</Link>
            {user ? (
              <>
                {providers.google && (
                  <button
                    className="chip"
                    onClick={async () => {
                      const { error } = await client().auth.linkIdentity({
                        provider: "google",
                        options: {
                          redirectTo: location.origin + "/auth/callback",
                        },
                      });
                      if (error)
                        message(
                          "Linking unavailable. Check identity provider settings.",
                        );
                    }}
                  >
                    Link Google
                  </button>
                )}
                {user.app_metadata.role === "admin" && (
                  <Link href="/admin">Administration</Link>
                )}
                <button
                  className="btn outline"
                  onClick={async () => {
                    const { error } = await client().auth.signOut();
                    if (error) message("Sign out failed. Retry.");
                    else location.replace("/");
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link href="/login">{t("Sign in")}</Link>
            )}
          </div>
        </div>
        {owner ? (
          <Editor
            key={profile.id}
            profile={profile}
            family={owner.id !== profile.id}
          />
        ) : (
          <div className="card stack">
            <Pixel size={74} />
            <h2>{t("Profile")}</h2>
            <p>
              Save personal preferences, opt into nutrition targets, or create a
              family profile.
            </p>
            <Link className="btn" href={user ? "/onboarding" : "/signup"}>
              {t("Get started")}
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
export function Privacy() {
  const { owner, retain, refresh, message } = useStore(),
    { user } = useUI();
  async function erase(action: string) {
    if (
      !confirm(
        action === "erase"
          ? "Permanently delete your account, family profiles, records and photos?"
          : "Permanently remove all stored photos?",
      )
    )
      return;
    try {
      const r = await fetch("/api/account", {
        method: "DELETE",
        headers: { "x-nutrilens-action": action },
      });
      if (!r.ok) {
        message((await r.json()).message);
        return;
      }
      if (action === "erase") location.replace("/");
      else message("Photos removed");
    } catch {
      message("Deletion failed. Retry.");
    }
  }
  return (
    <>
      <h1>Privacy & data</h1>
      <section className="card stack">
        <p>
          Images are compressed and stripped of location metadata. Analysis runs
          on the inference service. Enhanced vision sends the image to a
          separate provider only when selected. NutriLens never trains on these
          images. Barcode lookup sends the code to Open Food Facts.
        </p>
        <p>
          Guest entries live in memory until you reload. Signed-in entries stay
          with your account until deleted. Saved scans keep their text even if
          you remove photos. Deleting a profile removes its entries. Device
          display preferences stay on this browser.
        </p>
        {user ? (
          <>
            {owner && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={retain}
                  onChange={async (e) => {
                    const value = e.target.checked,
                      db = client();
                    const result = await db
                      .from("user_preferences")
                      .upsert(
                        { owner_id: owner.id, retain_images: value },
                        { onConflict: "owner_id" },
                      );
                    if (result.error) {
                      message("Preference update failed.");
                      return;
                    }
                    const { error } = await db
                      .from("consent_records")
                      .insert({ purpose: "photo-retention", granted: value });
                    if (error)
                      message("Consent record failed. Review settings.");
                    await refresh();
                  }}
                />
                Keep photos with saved scans until deleted
              </label>
            )}
            <button className="chip" onClick={() => erase("photos")}>
              Remove stored images
            </button>
            <a href="/api/account" download>
              Download my records (JSON)
            </a>
            <p>
              For account deletion, sign in again within the last ten minutes.
            </p>
            <button className="btn danger" onClick={() => erase("erase")}>
              Delete my account
            </button>
          </>
        ) : (
          <Link href="/login">Sign in for account data controls</Link>
        )}
      </section>
    </>
  );
}
