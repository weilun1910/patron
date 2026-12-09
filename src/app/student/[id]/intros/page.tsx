import { notFound } from "next/navigation";
import type { StudentIntro } from "@/match/views";
import { IntrosView } from "@/components/student/intros-list";
import { getIntrosForStudent } from "@/server/startups";
import { getProfile } from "@/server/students";
import { introSeer, studentPage } from "@/server/ownership";

export default async function IntrosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await studentPage(id, "own");
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  // A failed read goes to the error page. Showing "No intros yet" to a student who has requests would be a lie.
  // A sample student's requests from other visitors' copies of sample startups are theirs alone (src/intros/sandbox.ts).
  const intros: StudentIntro[] = await getIntrosForStudent(id, await introSeer());
  // A sample profile can be read but not answered for, except the requests this visitor's own copies sent it: every
  // other button is switched off.
  return <IntrosView studentId={id} published={graph.student.published} intros={intros} sample={access === "view"} />;
}
