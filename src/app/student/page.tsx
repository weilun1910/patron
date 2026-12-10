import Link from "next/link";
import { IconArrowRight, IconPlus } from "@/components/icons";
import type { Student } from "@/core/types";
import { EmptyState, LinkButton, Pill, SampleTag } from "@/components/ui";
import { Avatar } from "@/components/faces";
import { Arrive, CardFoot, RaisedLink } from "@/components/kit";
import { Board, Strip } from "@/components/kit/tool";
import { slotClass } from "@/components/kit/student";
import { photoOf } from "@/core/photos";
import { listStudents } from "@/server/students";
import { myStudents, ownerCheckOn } from "@/server/ownership";
import { byWhoToChoose } from "@/core/owner-keys";

// Reads live data on every request. Without this the production build freezes the page at build time.
export const dynamic = "force-dynamic";

export default async function ChooseStudent() {
  let students: Student[] = [];
  let mine = new Set<string>();
  let failed = false;
  try {
    // Everyone sees every profile. With the owner check on, a real one opens read-only unless this browser made it
    // (src/server/ownership.ts).
    students = (await listStudents()).slice().sort(byWhoToChoose);
    mine = await myStudents(students);
  } catch {
    failed = true;
  }

  const checkOn = ownerCheckOn();
  return (
    <main>
      <Strip
        title="Choose a student"
        line={checkOn ? "There is no login yet, so you pick who you are. You'll see everyone's real profiles and the sample students here. Anyone can look at a profile's work, and only the person who made it can change it." : "There is no login in this build, so you pick who you are. Each student sees their own work, what startups see, and the intros waiting for them."}
        aside={
          failed ? undefined : (
            <LinkButton href="/student/new" variant="primary">
              <IconPlus className="size-4" />
              Start a new profile
            </LinkButton>
          )
        }
      />

      <Board>
        {failed ? (
          <EmptyState className="mt-4" title="Patron couldn't load the students">
            Reload the page in a moment. If it keeps happening, the database may still be starting.
          </EmptyState>
        ) : (
          // One column is given a floor of zero, so a long major shortens with an ellipsis and can't widen the page.
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {students.map((s, i) => (
              <Arrive as="li" key={s.id} i={Math.min(i, 8) * 0.5} className="min-w-0">
                <RaisedLink href={`/student/${s.id}`} className="h-full">
                  <div className="flex h-full flex-col">
                    <div className="flex items-center gap-3.5 px-5 pb-4 pt-5">
                      <Avatar name={s.name} photo={photoOf(s.id)} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-heading font-semibold text-ink">{s.name}</p>
                        <p className="truncate text-small text-ink-3">
                          {s.major}, class of {s.classYear}
                        </p>
                      </div>
                      <IconArrowRight className="size-4 shrink-0 text-ink-4 transition-[color,translate] duration-200 group-hover:translate-x-0.5 group-hover:text-ink" />
                    </div>
                    <CardFoot className="mt-auto flex flex-wrap items-center gap-1.5 px-5 py-2.5">
                      {s.published ? (
                        <Pill tone="moss" dot>
                          Matching anonymously
                        </Pill>
                      ) : (
                        <Pill>Not published</Pill>
                      )}
                      <span className="ml-auto flex items-center gap-1.5">
                        {s.isSample ? <SampleTag /> : null}
                        {s.isSample ? null : mine.has(s.id) ? <Pill>Yours</Pill> : checkOn ? <Pill>Real profile</Pill> : null}
                      </span>
                    </CardFoot>
                  </div>
                </RaisedLink>
              </Arrive>
            ))}
            <Arrive as="li" i={Math.min(students.length, 9) * 0.5} className="min-w-0">
              <Link href="/student/new" className={slotClass({ press: true, extra: "group flex h-full min-h-[116px] flex-col justify-center px-5 py-4" })}>
                <span className="flex items-center gap-2 font-medium">
                  <IconPlus className="size-4" />
                  Start a new profile
                </span>
                <span className="mt-1 text-small text-ink-3">{checkOn ? "Link your work and see what Patron finds. Anyone with the team passcode can look at your profile here. Startups see nothing until you publish." : "Link your work and see what Patron finds. Nothing is shown to startups until you publish."}</span>
              </Link>
            </Arrive>
          </ul>
        )}
      </Board>
    </main>
  );
}
