import { notFound } from "next/navigation";
import type { StudentIntro } from "@/match/views";
import { IntrosView } from "@/components/student/intros-list";
import { getIntrosForStudent } from "@/server/startups";
import { getProfile } from "@/server/students";

export default async function IntrosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  // A failed read goes to the error page. Showing "No intros yet" to a student who has requests would be a lie.
  const intros: StudentIntro[] = await getIntrosForStudent(id);
  return <IntrosView studentId={id} published={graph.student.published} intros={intros} />;
}
