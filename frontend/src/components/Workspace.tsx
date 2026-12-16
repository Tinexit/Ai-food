"use client";
import { useQuery } from "@tanstack/react-query";
import {
  Fragment,
  createContext,
  useContext,
  useState,
  useEffect,
} from "react";
import { usePathname } from "next/navigation";
import { Pixel } from "./Pixel";
import Link from "next/link";
import { client } from "@/lib/client";
import { useUI } from "./Shell";
import { adult, type Food, type Plate } from "@/lib/nutrition";
export type Prefs = {
  diet?: string;
  allergies?: string;
  activity?: string;
  goal?: string;
  cuisine?: string;
  weight?: number;
  height?: number;
  calories?: boolean;
  water?: number;
  interval?: number;
  badges?: boolean;
  lang?: string;
};
export type Profile = {
  id: string;
  name: string;
  age_group: string;
  preferences: Prefs;
};
type Details = {
  items?: Food[];
  ml?: number;
  method?: string;
  notes?: string;
  photo?: string;
  model?: string;
  yield?: number;
  kcal?: number;
  protein?: number;
};
export type Entry = {
  id: string;
  family_id: string | null;
  day: string;
  title: string;
  details: Details;
};
export type Draft = {
  recipeName?: string;
  items: Food[];
  photo?: string;
  plate?: Plate;
  day?: string;
  title?: string;
  edit?: string;
  notes?: string;
};
const tables = [
  "meal_logs",
  "food_scans",
  "hydration_logs",
  "recipes",
  "saved_foods",
  "meal_plans",
  "nutrition_goals",
] as const;
type Table = (typeof tables)[number];
type NewEntry = Pick<Entry, "day" | "title" | "details">;
type Store = {
  profile: Profile;
  owner?: Profile;
  family: Profile[];
  select: (id: string) => void;
  rows: (tab: Table) => Entry[];
  save: (tab: Table, entry: NewEntry, id?: string) => Promise<boolean>;
  remove: (tab: Table, id: string) => Promise<void>;
  draft: Draft;
  setDraft: (d: Draft) => void;
  retain: boolean;
  refresh: () => Promise<unknown>;
  busy: boolean;
  calories: boolean;
  message: (m: string) => void;
};
const Context = createContext<Store | null>(null);
export const useStore = () => useContext(Context)!;
const guest: Profile = {
  name: "Guest",
  id: "",
  age_group: "guest",
  preferences: {},
};
const empty = () =>
  Object.fromEntries(tables.map((t) => [t, [] as Entry[]])) as Record<
    Table,
    Entry[]
  >;
export function Workspace({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    { user, loading } = useUI(),
    [selected, choose] = useState(""),
    [local, record] = useState(empty),
    [draft, setDraft] = useState<Draft>({ items: [] }),
    [busy, pending] = useState(false),
    [msg, message] = useState("");
  const home = [
    "/",
    "/about",
    "/help",
    "/login",
    "/signup",
    "/verify",
    "/recover",
    "/reset",
  ].includes(path);
  const query = useQuery({
    queryKey: ["workspace", user?.id],
    enabled: !!user && !home,
    staleTime: 30000,
    gcTime: 0,
    retry: 1,
    queryFn: async () => {
      const db = client(),
        id = user!.id;
      const [account, relatives, prefs] = await Promise.all([
        db.from("profiles").select("*").eq("id", id).maybeSingle(),
        db.from("family_profiles").select("*").eq("owner_id", id),
        db
          .from("user_preferences")
          .select("retain_images")
          .eq("owner_id", id)
          .maybeSingle(),
      ]);
      if (account.error || relatives.error || prefs.error)
        throw Error(
          "Could not load profiles. Check the migrations and connection.",
        );
      const data = empty();
      await Promise.all(
        tables.map(async (tab) => {
          for (let from = 0; ; from += 500) {
            const response = await db
              .from(tab)
              .select("id,day,title,family_id,details")
              .eq("owner_id", id)
              .order("day", { ascending: false })
              .order("created_at", { ascending: false })
              .order("id")
              .range(from, from + 499);
            if (response.error) throw Error("Your diary could not be loaded.");
            data[tab].push(...response.data);
            if (response.data.length < 500) break;
          }
        }),
      );
      return {
        data,
        owner: account.data as Profile | null,
        family: relatives.data as Profile[],
        retain: !!prefs.data?.retain_images,
      };
    },
  });
  const owner = query.data?.owner ?? undefined,
    family = query.data?.family ?? [],
    relative = family.find((x) => x.id === selected),
    profile = relative ?? owner ?? guest,
    fid = relative?.id ?? null;
  const entries = user ? query.data?.data : local;
  const rows = (tab: Table) =>
    (entries?.[tab] || []).filter((r) => r.family_id === fid);
  const { refetch } = query;
  const refresh = () => refetch();
  useEffect(() => {
    if (!user || home || !("BroadcastChannel" in window)) return;
    const sync = new BroadcastChannel("nutrilens-changes-" + user.id);
    const update = () => {
      void refetch();
    };
    sync.addEventListener("message", update);
    return () => sync.close();
  }, [user, home, refetch]);
  function broadcast() {
    if (user && "BroadcastChannel" in window) {
      const sync = new BroadcastChannel("nutrilens-changes-" + user.id);
      sync.postMessage("refresh");
      sync.close();
    }
  }
  function select(id: string) {
    choose(id);
    setDraft({ items: [] });
    message("");
  }
  async function save(tab: Table, entry: NewEntry, id?: string) {
    if (busy) return false;
    if (user && !owner) {
      message("Finish onboarding to save your data.");
      return false;
    }
    pending(true);
    try {
      if (user) {
        const base = client().from(tab);
        const result = await (
          id
            ? base.update(entry).eq("id", id)
            : base.insert({ ...entry, family_id: fid })
        )
          .select("id")
          .single();
        if (result.error) throw result.error;
        await refresh();
      } else {
        const row = {
          ...entry,
          id: id || crypto.randomUUID(),
          family_id: null,
        };
        record((old) => ({
          ...old,
          [tab]: [row, ...old[tab].filter((x) => x.id !== id)],
        }));
      }
      broadcast();
      message("Saved");
      return true;
    } catch {
      message("Could not save. Check your connection and retry.");
      return false;
    } finally {
      pending(false);
    }
  }
  async function remove(tab: Table, id: string) {
    if (!confirm("Delete this entry?")) return;
    try {
      if (user) {
        const photo = rows(tab).find((r) => r.id === id)?.details.photo;
        if (photo && tab === "food_scans") {
          const { error } = await client()
            .storage.from("food-scans")
            .remove([photo]);
          if (error) throw error;
        }
        const { error } = await client()
          .from(tab)
          .delete()
          .eq("id", id)
          .select("id")
          .single();
        if (error) throw error;
        await refresh();
      } else
        record((old) => ({
          ...old,
          [tab]: old[tab].filter((r) => r.id !== id),
        }));
      broadcast();
      message("Entry deleted");
    } catch {
      message("Deletion failed. Retry.");
    }
  }
  useEffect(() => {
    if (!msg) return;
    const timer = setTimeout(() => message(""), 4400);
    return () => clearTimeout(timer);
  }, [msg]);
  useEffect(() => {
    const mins = profile.preferences.interval;
    if (!mins) return;
    const timer = setInterval(
      () => message("Nori · Time for a water break?"),
      mins * 60000,
    );
    return () => clearInterval(timer);
  }, [profile]);
  const calories =
    !user || (adult(profile.age_group) && !!profile.preferences.calories);
  return (
    <Context.Provider
      value={{
        profile,
        owner,
        family,
        select,
        rows,
        save,
        remove,
        draft,
        setDraft,
        retain: !!query.data?.retain,
        refresh,
        busy,
        calories,
        message,
      }}
    >
      {!home && !loading && (
        <div className="status">
          {user ? (
            query.isError ? (
              <div role="alert">
                Could not sync. <button onClick={() => refresh()}>Retry</button>
              </div>
            ) : !owner && !query.isPending && path !== "/onboarding" ? (
              <Link href="/onboarding">
                Complete onboarding to save your entries
              </Link>
            ) : family.length > 0 ? (
              <select
                aria-label="Current profile"
                value={fid ?? ""}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">{owner?.name}</option>
                {family.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            ) : null
          ) : (
            <span>
              Guest · Entries clear on reload.{" "}
              <Link href="/login">Sign in</Link>
            </span>
          )}
        </div>
      )}
      {user && !home && query.isPending ? (
        <div className="skeleton">Loading profile…</div>
      ) : (
        <Fragment key={fid || "me"}>{children}</Fragment>
      )}
      {msg && (
        <div role="status" className="toast row">
          {msg === "Saved" && <Pixel name="heart" size={22} />}
          {msg}
        </div>
      )}
    </Context.Provider>
  );
}
