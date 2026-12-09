import { notFound } from "next/navigation";
import { Title } from "@/components/ui";
import { PreferencesForm } from "@/components/student/preferences-form";
import { PreferencesSwitches } from "@/components/student/preferences-switches";
import { getProfile } from "@/server/students";

const WORK_TYPES = new Set(["project", "experience", "writing", "course"]);

export default async function PreferencesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  const { student } = graph;
  const hasWork = graph.nodes.some((n) => WORK_TYPES.has(n.type) && n.visible);

  return (
    <div>
      <Title>What you want next</Title>
      <p className="mt-1.5 max-w-[640px] text-ink-2">Preferences decide which roles you are matched to. They never change how your work is judged.</p>

      <div className="mt-9 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <PreferencesForm studentId={id} initial={student.preferences} />
        <PreferencesSwitches studentId={id} published={student.published} autoApply={student.autoApplyUpdates} hasWork={hasWork} />
      </div>
    </div>
  );
}
