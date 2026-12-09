import { EmptyState, Heading, Title } from "@/components/ui";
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
    <>
      <Title>Removed</Title>
      <p className="mt-1.5 max-w-[680px] text-ink-2">Nobody can see, pick or search what&apos;s here. Put one back and it returns as it was, with its sources, roles and intros.</p>
      {data ? (
        <div className="mt-8 grid gap-8">
          <section>
            <Heading className="mb-3">Students</Heading>
            <StudentList rows={data.students} empty="No students are removed." />
          </section>
          <section>
            <Heading className="mb-3">Startups</Heading>
            <StartupList rows={data.startups} empty="No startups are removed." />
          </section>
        </div>
      ) : (
        <EmptyState className="mt-8" title="Patron couldn't load what you removed">
          Reload the page in a moment.
        </EmptyState>
      )}
    </>
  );
}
