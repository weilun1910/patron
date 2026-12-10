import { About, Board } from "@/components/kit/tool";
import { EmptyState } from "@/components/ui";
import { StudentList } from "@/components/admin/rows";
import { adminStudents, type AdminStudentRow } from "@/server/admin";
import { adminPage } from "@/server/admin-access";

export const dynamic = "force-dynamic";

export default async function AdminStudents() {
  await adminPage();
  let rows: AdminStudentRow[] | null = null;
  try {
    rows = await adminStudents("live");
  } catch (e) {
    console.error("[admin] students", e);
  }
  const real = rows?.filter((s) => !s.isSample).length ?? 0;
  return (
    <Board>
      <About
        title="Students"
        aside={
          rows ? (
            <p className="text-small tabular-nums text-ink-3">
              {rows.length} {rows.length === 1 ? "student" : "students"}, {real} real
            </p>
          ) : undefined
        }
      >
        Everyone with a profile on Patron, newest first. When you remove someone, they leave every list, search and shortlist until you put them back.
      </About>
      {rows ? <StudentList rows={rows} empty="Nobody has made a profile yet." /> : <EmptyState title="Patron couldn't load the students">Reload the page in a moment.</EmptyState>}
    </Board>
  );
}
