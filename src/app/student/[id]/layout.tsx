import { SubNav } from "@/components/ui-client";
import { Opening } from "@/components/kit";
import { SampleTag } from "@/components/ui";
import { Avatar } from "@/components/faces";
import { photoOf } from "@/core/photos";
import type { Student } from "@/core/types";
import { listStudents } from "@/server/students";
import { ViewOnlyNote } from "@/components/owner-link";
import { getIntrosForStudent } from "@/server/startups";
import { introSeer, ownerCheckOn, studentView } from "@/server/ownership";
import { EditDetails } from "@/components/student/edit-details";

export default async function StudentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  // With the owner check on (src/server/ownership.ts), someone else's profile shows only its anonymous card.
  const { access, owner } = await studentView(id);
  // No way back to a list of students: in the pilot /student only sends a student to their own dashboard, which is
  // where they already are. The tabs below and the top bar's Dashboard and Sign out are the way around.
  if (access === "preview") {
    return (
      <>
        <Opening
          part="section"
          notes={<ViewOnlyNote>This is someone else’s profile, so you see the anonymous card founders get. Only the student who made it can open the rest.</ViewOnlyNote>}
        />
        <div data-sheet className="mx-auto w-full max-w-[1200px] px-4 pb-24 pt-1 sm:px-6 sm:pt-6">
          {children}
        </div>
      </>
    );
  }
  let me: Student | undefined;
  let waiting = 0;
  try {
    me = (await listStudents()).find((s) => s.id === id);
  } catch {}
  try {
    // A sample student's requests from other visitors' copies of sample startups aren't this visitor's to see.
    if (access !== "shown") waiting = (await getIntrosForStudent(id, await introSeer())).filter((i) => i.status === "requested").length;
  } catch {}
  return (
    <>
      {/* Whose profile this is, on the night ground above the sheet. Only on the student's own pages, where their name already shows. */}
      <Opening
        part="section"
        navAt="foot"
        nav={
          <SubNav
            items={[
              { href: `/student/${id}`, label: access === "shown" ? "Their work" : "Your work", short: "Work", exact: true },
              { href: `/student/${id}/preview`, label: "What startups see", short: "Preview" },
              // A real profile shown to everyone keeps its intros and preferences for its owner.
              ...(access === "shown"
                ? []
                : [
                    { href: `/student/${id}/intros`, label: "Intros", count: waiting },
                    { href: `/student/${id}/preferences`, label: "Preferences" },
                  ]),
            ]}
          />
        }
        notes={
          access === "view" || access === "shown" || owner ? (
            <>
              {access === "shown" ? <ViewOnlyNote>This is a real student’s profile, built from their own work. You can look around but not change it. Their intros, their preferences and anything they hid stay theirs.</ViewOnlyNote> : null}
              {access === "view" ? <ViewOnlyNote>This is a sample profile, so you can look around but not change it. If your copy of a sample startup asks this student for an intro, you can answer that request as them on Intros.</ViewOnlyNote> : null}
            </>
          ) : undefined
        }
        mark={me ? (
          <>
            <span className="flex sm:hidden"><Avatar name={me.name} photo={photoOf(me)} size={40} /></span>
            <span className="hidden sm:flex"><Avatar name={me.name} photo={photoOf(me)} size={64} /></span>
          </>
        ) : undefined}
        title={me?.name}
        tag={
          me?.isSample ? (
            <SampleTag />
          ) : me && access === "edit" ? (
            // The student's own profile. Deleting it is for the browser that made it, never a workspace the admin opened.
            <EditDetails student={{ id: me.id, name: me.name, email: me.email, classYear: me.classYear, major: me.major, photo: photoOf(me) }} canDelete={owner || !ownerCheckOn()} />
          ) : undefined
        }
        lead={me ? `${me.major}, class of ${me.classYear}` : undefined}
      />
      <div data-sheet className="mx-auto w-full max-w-[1200px] px-4 pb-24 pt-1 sm:px-6 sm:pt-6">
        {children}
      </div>
    </>
  );
}
