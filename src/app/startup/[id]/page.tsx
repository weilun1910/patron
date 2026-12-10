import { notFound } from "next/navigation";
import { type RoleRow, StartupHome } from "@/components/startup/startup-home";
import { getShortlist, getStartup } from "@/server/startups";
import { startupPage, startupView } from "@/server/ownership";

export default async function StartupHomePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await startupPage(id);
  const startup = await getStartup(id).catch(() => null);
  if (!startup) notFound();
  // Start over is for the visitor whose copy it is, not for the admin who opened it from the admin page.
  const mine = startup.sampleOf ? (await startupView(id)).copy : false;

  const rows: RoleRow[] = await Promise.all(
    startup.roles
      .slice()
      .reverse()
      .map(async (role) => {
        if (role.status !== "matched" && role.status !== "open") return { role, shortlisted: 0, run: null };
        try {
          const { run, candidates } = await getShortlist(role.id);
          return { role, run, shortlisted: candidates.filter((c) => c.verdict === "shortlisted").length };
        } catch {
          return { role, shortlisted: 0, run: null };
        }
      }),
  );

  return <StartupHome startup={startup} rows={rows} mine={mine} />;
}
