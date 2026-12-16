import { notFound } from "next/navigation";
import dynamic from "next/dynamic";
import { Suspense } from "react";
import { Auth } from "@/components/Auth";
import { Account, Privacy } from "@/components/Account";
import { Info } from "@/components/Info";
const Scanner = dynamic(() =>
  import("@/components/Scanner").then((m) => m.Scanner),
);
const Barcode = dynamic(() => import("@/components/Barcode"));
const Dashboard = dynamic(() => import("@/components/Dashboard"));
const Results = dynamic(() =>
  import("@/components/Food").then((m) => m.Results),
);
const Explore = dynamic(() =>
  import("@/components/Food").then((m) => m.Explore),
);
const Water = dynamic(() =>
  import("@/components/Journal").then((m) => m.Water),
);
const Collection = dynamic(() =>
  import("@/components/Journal").then((m) => m.Collection),
);
export default async function Page({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const views: Record<string, React.ReactNode> = {
    scan: <Scanner mode="meal" />,
    freshness: <Scanner mode="freshness" />,
    label: <Scanner mode="label" />,
    results: <Results />,
    barcode: <Barcode />,
    explore: <Explore />,
    diary: <Collection page="diary" />,
    planner: <Collection page="planner" />,
    saved: <Collection page="saved" />,
    history: <Collection page="history" />,
    hydration: (
      <>
        <h1>Water diary</h1>
        <Water />
      </>
    ),
    privacy: <Privacy />,
    ...Object.fromEntries(
      ["dashboard", "insights", "progress"].map((s) => [
        s,
        <Dashboard key={s} page={s} />,
      ]),
    ),
    ...Object.fromEntries(
      ["verify", "recover", "reset"].map((s) => [s, <Auth key={s} mode={s} />]),
    ),
    ...Object.fromEntries(
      ["family", "onboarding", "settings"].map((s) => [
        s,
        <Account key={s} page={s} />,
      ]),
    ),
    help: <Info help />,
    about: <Info />,
  };
  if (!Object.hasOwn(views, page)) notFound();
  return (
    <Suspense fallback={<div className="skeleton">Loading…</div>}>
      {views[page]}
    </Suspense>
  );
}
