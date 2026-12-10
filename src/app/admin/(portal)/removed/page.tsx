import { About, Board } from "@/components/kit/tool";
import { EmptyState, Heading } from "@/components/ui";
import { StartupList, StudentList } from "@/components/admin/rows";
import { adminStartups, adminStudents, type AdminStartupRow, type AdminStudentRow } from "@/server/admin";
import { adminPage } from "@/server/admin-access";

export const dynamic = "force-dynamic";

export default async function AdminRemoved() {
  await adminPage();
  let data: { students: AdminStudentRow[]; startups: AdminStartupRow[] } | null = null;
  try {
    const [students, startups] = await Promise.all([adminStudents("removed"), adminStartups("removed")]);
    data = { students, startups };
  } catch (e) {
    console.error("[admin] removed", e);
  }
  return (
    <Board>
      <About title="Removed">Nobody can see, pick or search what&apos;s here. Put one back and it returns as it was, with its sources, roles and intros.</About>
      {data ? (
        <div className="grid gap-7">
          <section>
            <Heading className="mb-2.5">Students</Heading>
            <StudentList rows={data.students} empty="No students are removed." />
          </section>
          <section>
            <Heading className="mb-2.5">Startups</Heading>
            <StartupList rows={data.startups} empty="No startups are removed." />
          </section>
        </div>
      ) : (
        <EmptyState title="Patron couldn't load what you removed">Reload the page in a moment.</EmptyState>
      )}
    </Board>
  );
}
