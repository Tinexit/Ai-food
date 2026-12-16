import { createBrowserClient } from "@supabase/ssr";
export const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export function client() {
  if (!url || !key)
    throw Error("Supabase is not configured. See Help for setup.");
  return createBrowserClient(url, key);
}
