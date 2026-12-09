import Link from "next/link";
import { IconArrowRight, IconPlus } from "@/components/icons";
import type { Student } from "@/core/types";
import { EmptyState, Hint, Page, Pill, SampleTag, Title } from "@/components/ui";
import { Avatar } from "@/components/faces";
import { photoOf } from "@/core/photos";
import { listStudents } from "@/server/students";
import { ownerCheckOn, visibleIds } from "@/server/ownership";
import { byWhoToChoose, isShownProfile } from "@/core/owner-keys";

// Reads live data on every request. Without this the production build freezes the page at build time.
export const dynamic = "force-dynamic";

export default async function ChooseStudent() {
  let students: Student[] = [];
  let failed = false;
  try {
    // With the owner check on, only the samples and the profiles this browser made (src/server/ownership.ts).
    students = (await visibleIds(await listStudents())).slice().sort(byWhoToChoose);
  } catch {
    failed = true;
  }

  return (
    <Page>
      <Title>Choose a student</Title>
      <p className="mt-1.5 max-w-[620px] text-ink-2">{ownerCheckOn() ? "There is no login yet, so you pick who you are. You'll see one real profile and the sample students here, plus any profile you made in this browser." : "There is no login in this build, so you pick who you are. Each student sees their own work, what startups see, and the intros waiting for them."}</p>

      {failed ? (
        <EmptyState className="mt-10" title="Patron couldn't load the students">
          Reload the page in a moment. If it keeps happening, the database may still be starting.
        </EmptyState>
      ) : (
        <ul className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {students.map((s) => (
            <li key={s.id}>
              <Link
                href={`/student/${s.id}`}
                className="group flex h-full flex-col rounded-card border border-hairline bg-surface p-5 transition-colors duration-150 hover:border-ink-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={s.name} photo={photoOf(s.id)} size={40} />
                    <div className="min-w-0">
                      <p className="truncate text-heading font-semibold text-ink">{s.name}</p>
                      <Hint className="mt-0.5 truncate">
                        {s.major}, class of {s.classYear}
                      </Hint>
                    </div>
                  </div>
                  <IconArrowRight className="mt-1 size-4 shrink-0 text-ink-4 transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-ink" />
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-5">
                  {s.published ? (
                    <Pill tone="moss" dot>
                      Matching anonymously
                    </Pill>
                  ) : (
                    <Pill>Not published</Pill>
                  )}
                  {s.isSample ? <SampleTag /> : null}
                  {isShownProfile(s.id) ? <Pill>Real profile</Pill> : null}
                </div>
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/student/new"
              className="group flex h-full min-h-[132px] flex-col justify-center rounded-card border border-dashed border-line p-5 text-ink-2 transition-colors duration-150 hover:border-ink-3 hover:text-ink"
            >
              <span className="flex items-center gap-2 font-medium">
                <IconPlus className="size-4" />
                Start a new profile
              </span>
              <span className="mt-1 text-small text-ink-3">Link your work and see what Patron finds. Nothing is shown to startups until you publish.</span>
            </Link>
          </li>
        </ul>
      )}
    </Page>
  );
}
