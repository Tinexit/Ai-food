export const dynamic = "force-dynamic";
import { server, privileged } from "@/lib/server";
import { notFound } from "next/navigation";
export default async function Admin() {
  const db = await server();
  const user = (await db?.auth.getUser())?.data.user;
  if (user?.app_metadata.role !== "admin") notFound();
  const service = privileged();
  if (!service)
    return <p>Admin reporting is unconfigured. Set the server secret.</p>;
  const counts = await Promise.all(
    ["profiles", "food_scans", "meal_logs", "user_feedback"].map(
      async (table) => {
        const { count, error } = await service
          .from(table)
          .select("id", { count: "exact", head: true });
        return (
          <div key={table} className="card">
            <h3>{table}</h3>
            {error ? "Unavailable" : count}
          </div>
        );
      },
    ),
  );
  const { error } = await service
    .from("audit_logs")
    .insert({ actor_id: user.id, event: "view_aggregates" });
  if (error) return <p>Audit logging unavailable.</p>;
  return (
    <>
      <h1>Administration</h1>
      <div className="split">{counts}</div>
    </>
  );
}
