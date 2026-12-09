import { SubNav } from "@/components/ui-client";
import { SampleTag } from "@/components/ui";
import { Avatar } from "@/components/faces";
import { photoOf } from "@/core/photos";
import type { Student } from "@/core/types";
import { listStudents } from "@/server/students";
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
  let me: Student | undefined;
  let waiting = 0;
  try {
    me = (await listStudents()).find((s) => s.id === id);
  } catch {}
  try {
    // A sample student's requests from other visitors' copies of sample startups aren't this visitor's to see.
    waiting = (await getIntrosForStudent(id, await introSeer())).filter((i) => i.status === "requested").length;
  } catch {}
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
      {access === "view" ? <ViewOnlyNote>This is a sample profile, so you can look around but not change it. If your copy of a sample startup asks this student for an intro, you can answer that request as them on Intros.</ViewOnlyNote> : null}
      {owner ? <OwnerLink subjectId={id} what="profile" /> : null}
      {me ? <Identity student={me} /> : null}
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

/** Whose profile this is, above its tabs. Only on the student's own pages, where their name already shows. */
function Identity({ student }: { student: Student }) {
  const photo = photoOf(student.id);
  return (
    <div className="flex items-center gap-3 pb-5 pt-3 sm:gap-4">
      <span className="hidden sm:block">
        <Avatar name={student.name} photo={photo} size={64} />
      </span>
      <span className="sm:hidden">
        <Avatar name={student.name} photo={photo} size={40} />
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-2">
          <span className="truncate text-heading font-semibold text-ink">{student.name}</span>
          {student.isSample ? <SampleTag /> : null}
        </p>
        <p className="mt-0.5 truncate text-small text-ink-3">
          {student.major}, class of {student.classYear}
        </p>
      </div>
    </div>
  );
}
