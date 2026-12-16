import { readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const settingsFile = new URL("../.env.supabase-dev", import.meta.url);
const appFile = new URL("../frontend/.env.local", import.meta.url);
const secrets = parseEnv(readFileSync(settingsFile, "utf8"));
const app = parseEnv(readFileSync(appFile, "utf8"));
const ref = secrets.SUPABASE_PROJECT_REF;
const origin = "http://localhost:3000";
const base = "https://" + ref + ".supabase.co";
const management = "https://api.supabase.com/v1/projects/" + ref;
const mode = process.argv[2] || "--status";

function check(condition, message) {
  if (!condition) throw new Error(message);
}
check(
  ["--status", "--sync", "--apply"].includes(mode),
  "Use --status, --sync or --apply.",
);
check(
  /^[a-z]{20}$/.test(ref) &&
    app.NEXT_PUBLIC_SUPABASE_URL === base &&
    app.APP_ORIGIN === origin,
  "Expected a matching Supabase development project and http://localhost:3000.",
);
check(
  app.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"),
  "Missing publishable key.",
);

async function api(url, options) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  }).catch(() => {
    throw new Error("Connection to Supabase failed.");
  });
  check(
    res.ok,
    "Supabase returned HTTP " +
      res.status +
      ". Check project access and configuration.",
  );
  return res.json();
}

function group(names) {
  const present = names.filter((n) => secrets[n]);
  check(
    !present.length || present.length === names.length,
    "Incomplete group. Set all of " + names.join(", "),
  );
  return present.length > 0;
}

async function apply() {
  check(
    secrets.SUPABASE_ACCESS_TOKEN,
    "Missing SUPABASE_ACCESS_TOKEN in .env.supabase-dev. Use --sync for Dashboard configuration.",
  );
  const headers = {
    Authorization: "Bearer " + secrets.SUPABASE_ACCESS_TOKEN,
    "Content-Type": "application/json",
  };
  const project = await api(management, { headers });
  check(
    project.name === "nutrilens-dev" &&
      project.id === ref &&
      project.status === "ACTIVE_HEALTHY",
    "Refusing changes outside active nutrilens-dev.",
  );
  const endpoint = management + "/config/auth";
  const current = await api(endpoint, { headers });
  check(
    !current.site_url || current.site_url.replace(/\/$/, "") === origin,
    "Review the existing site URL before changing this project.",
  );
  const redirects = new Set(
    (current.uri_allow_list || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  redirects.add(origin + "/auth/callback");
  redirects.add(origin + "/auth/callback?flow=reset");
  const patch = {
    site_url: origin,
    uri_allow_list: [...redirects].join(","),
    external_anonymous_users_enabled: false,
    external_email_enabled: true,
    mailer_autoconfirm: false,
  };
  if (group(["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"])) {
    check(
      secrets.GOOGLE_CLIENT_ID.endsWith(".apps.googleusercontent.com"),
      "Use the Google Web application client ID.",
    );
    check(
      !current.external_google_enabled ||
        current.external_google_client_id === secrets.GOOGLE_CLIENT_ID,
      "A different Google provider is already enabled.",
    );
    Object.assign(patch, {
      external_google_enabled: true,
      external_google_client_id: secrets.GOOGLE_CLIENT_ID,
      external_google_secret: secrets.GOOGLE_CLIENT_SECRET,
      external_google_skip_nonce_check: false,
    });
  }
  if (
    group([
      "TWILIO_ACCOUNT_SID",
      "TWILIO_AUTH_TOKEN",
      "TWILIO_MESSAGING_SERVICE_SID",
    ])
  ) {
    check(
      /^AC[a-f0-9]{32}$/i.test(secrets.TWILIO_ACCOUNT_SID) &&
        /^MG[a-f0-9]{32}$/i.test(secrets.TWILIO_MESSAGING_SERVICE_SID),
      "Check the Twilio Account and Messaging Service SIDs.",
    );
    check(
      !current.external_phone_enabled ||
        (current.sms_provider === "twilio" &&
          current.sms_twilio_account_sid === secrets.TWILIO_ACCOUNT_SID),
      "A different phone provider is already enabled.",
    );
    Object.assign(patch, {
      external_phone_enabled: true,
      sms_autoconfirm: false,
      sms_provider: "twilio",
      sms_twilio_account_sid: secrets.TWILIO_ACCOUNT_SID,
      sms_twilio_auth_token: secrets.TWILIO_AUTH_TOKEN,
      sms_twilio_message_service_sid: secrets.TWILIO_MESSAGING_SERVICE_SID,
      sms_max_frequency: Math.max(current.sms_max_frequency || 0, 60),
      rate_limit_sms_sent: Math.min(current.rate_limit_sms_sent || 5, 5),
      sms_otp_exp: 300,
      sms_otp_length: 6,
    });
  }
  await api(endpoint, {
    method: "PATCH",
    headers,
    body: JSON.stringify(patch),
  });
  const result = await api(endpoint, { headers });
  for (const key of [
    "site_url",
    "external_email_enabled",
    "mailer_autoconfirm",
    "external_anonymous_users_enabled",
    "external_google_enabled",
    "external_phone_enabled",
    "sms_autoconfirm",
    "sms_provider",
  ]) {
    if (key in patch)
      check(result[key] === patch[key], "Setting was not applied: " + key);
  }
  check(
    [...redirects].every((url) =>
      result.uri_allow_list.split(",").includes(url),
    ),
    "Check callback allow-list.",
  );
  return patch;
}

const applied = mode === "--apply" ? await apply() : {};
const observed = await api(base + "/auth/v1/settings", {
  headers: { apikey: app.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY },
});
const providers = observed.external;
check(
  typeof providers?.google === "boolean" &&
    typeof providers?.phone === "boolean",
  "Unexpected provider settings.",
);
console.log({
  project: ref,
  email: providers.email,
  emailVerification: !observed.mailer_autoconfirm,
  google: providers.google,
  phone: providers.phone,
  serverKeyPresent: Boolean(app.SUPABASE_SECRET_KEY),
});
if (mode !== "--status") {
  check(
    (!applied.external_google_enabled || providers.google) &&
      (!applied.external_phone_enabled || providers.phone),
    "Provider changes are still propagating. Retry --sync.",
  );
  check(
    !providers.phone || observed.phone_autoconfirm === false,
    "Confirm SMS verification is required before enabling the UI.",
  );
  let next = readFileSync(appFile, "utf8");
  for (const [key, value] of Object.entries({
    NEXT_PUBLIC_GOOGLE_ENABLED: providers.google,
    NEXT_PUBLIC_PHONE_ENABLED: providers.phone,
  })) {
    const line = new RegExp("^" + key + "=[^\\r\\n]*", "gm");
    check(next.match(line)?.length === 1, "Expected one entry for " + key);
    next = next.replace(line, key + "=" + value);
  }
  writeFileSync(appFile, next, "utf8");
  console.log(
    "Local provider flags synchronized. Rebuild Next.js if the flags changed.",
  );
}
