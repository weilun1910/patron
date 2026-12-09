import { notFound } from "next/navigation";
import type { StudentIntro } from "@/match/views";
import { IntrosView } from "@/components/student/intros-list";
import { getIntrosForStudent } from "@/server/startups";
import { getProfile } from "@/server/students";
import { studentPage } from "@/server/ownership";

export default async function IntrosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await studentPage(id);
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  // A failed read goes to the error page. Showing "No intros yet" to a student who has requests would be a lie.
  const intros: StudentIntro[] = await getIntrosForStudent(id);
  const view = <IntrosView studentId={id} published={graph.student.published} intros={intros} />;
  // A sample profile can be read but not answered for: every button inside is switched off.
  return access === "view" ? (
    <fieldset disabled className="min-w-0">
      {view}
    </fieldset>
  ) : (
    view
  );
}
