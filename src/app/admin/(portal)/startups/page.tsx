import { About, Board } from "@/components/kit/tool";
import { EmptyState } from "@/components/ui";
import { StartupList } from "@/components/admin/rows";
import { adminStartups, type AdminStartupRow } from "@/server/admin";
import { adminPage } from "@/server/admin-access";

export const dynamic = "force-dynamic";

export default async function AdminStartups() {
  await adminPage();
  let rows: AdminStartupRow[] | null = null;
  try {
    rows = await adminStartups("live");
  } catch (e) {
    console.error("[admin] startups", e);
  }
  const real = rows?.filter((s) => !s.isSample).length ?? 0;
  return (
    <Board>
      <About
        title="Startups"
        aside={
          rows ? (
            <p className="text-small tabular-nums text-ink-3">
              {rows.length} {rows.length === 1 ? "startup" : "startups"}, {real} real
            </p>
          ) : undefined
        }
      >
        Every startup on Patron, newest first. When you remove one, it leaves every list and its roles can&apos;t be searched until you put it back.
      </About>
      {rows ? <StartupList rows={rows} empty="No startups have joined yet." /> : <EmptyState title="Patron couldn't load the startups">Reload the page in a moment.</EmptyState>}
    </Board>
  );
}
