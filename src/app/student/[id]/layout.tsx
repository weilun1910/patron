import { SubNav } from "@/components/ui-client";
import { OwnerLink, ViewOnlyNote } from "@/components/owner-link";
import { getIntrosForStudent } from "@/server/startups";
import { introSeer, studentView } from "@/server/ownership";

export default async function StudentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  // With the owner check on (src/server/ownership.ts), someone else's profile shows only its anonymous card.
  const { access, owner } = await studentView(id);
  if (access === "preview") {
    return (
      <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
        <ViewOnlyNote>This is someone else&apos;s profile, so you see the anonymous card founders get. Only the student who made it can open the rest.</ViewOnlyNote>
        <div className="pb-24 pt-9">{children}</div>
      </div>
    );
  }
  let waiting = 0;
  try {
    // A sample student's requests from other visitors' copies of sample startups aren't this visitor's to see.
    waiting = (await getIntrosForStudent(id, await introSeer())).filter((i) => i.status === "requested").length;
  } catch {}
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
      {access === "view" ? <ViewOnlyNote>This is a sample profile, so you can look around but not change it. If your copy of a sample startup asks this student for an intro, you can answer that request as them on Intros.</ViewOnlyNote> : null}
      {owner ? <OwnerLink subjectId={id} what="profile" /> : null}
      <SubNav
        items={[
          { href: `/student/${id}`, label: "Your work", exact: true },
          { href: `/student/${id}/preview`, label: "What startups see" },
          { href: `/student/${id}/intros`, label: "Intros", count: waiting },
          { href: `/student/${id}/preferences`, label: "Preferences" },
        ]}
      />
      <div className="pb-24 pt-9">{children}</div>
    </div>
  );
}
