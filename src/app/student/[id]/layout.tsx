import { SubNav } from "@/components/ui-client";
import { OwnerLink, ViewOnlyNote } from "@/components/owner-link";
import { getIntrosForStudent } from "@/server/startups";
import { studentView } from "@/server/ownership";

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
    waiting = (await getIntrosForStudent(id)).filter((i) => i.status === "requested").length;
  } catch {}
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
      {access === "view" ? <ViewOnlyNote>This is a sample profile. You can look around every page, and nothing here can be changed.</ViewOnlyNote> : null}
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
