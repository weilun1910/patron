import { notFound } from "next/navigation";
import { Title } from "@/components/ui";
import { PreferencesForm } from "@/components/student/preferences-form";
import { PreferencesSwitches } from "@/components/student/preferences-switches";
import { getProfile } from "@/server/students";
import { studentPage } from "@/server/ownership";

const WORK_TYPES = new Set(["project", "experience", "writing", "course"]);

export default async function PreferencesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await studentPage(id, "own");
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  const { student } = graph;
  const hasWork = graph.nodes.some((n) => WORK_TYPES.has(n.type) && n.visible);
  const controls = (
    <div className="mt-7 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <PreferencesForm studentId={id} initial={student.preferences} />
      <PreferencesSwitches studentId={id} published={student.published} autoApply={student.autoApplyUpdates} hasWork={hasWork} />
    </div>
  );

  return (
    <div>
      <Title>What you want next</Title>
      <p className="mt-1.5 max-w-[600px] text-ink-2">Preferences decide which roles you are matched to. They never change how your work is judged.</p>

      {access === "view" ? (
        // A sample profile can be read but not changed: every control inside is switched off.
        <fieldset disabled className="min-w-0">
          {controls}
        </fieldset>
      ) : (
        controls
      )}
    </div>
  );
}
