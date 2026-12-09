"use client";

/**
 * The rest of "What startups see": what stays hidden (it sits beside the card, on the night ground), and every
 * startup Patron has sent the student's card to, with a one-step way to withdraw from any of them. A row is written
 * when a search puts the student on a shortlist, so the wording says "got", not "saw": the founder may not have
 * read it yet.
 */
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconBuilding, IconLink, IconLock, IconMail, IconPerson } from "../icons";
import { withdrawFromStartupAction } from "@/app/actions";
import { Button, Pill, timeAgo } from "../ui";
import { ErrorNote, arrive, fade, useAct } from "../ui-client";
import { Arrive, Count, SectionHeading } from "../kit";
import { Slot, Strip } from "../kit/student";
import { StartupLogo } from "../faces";
import type { LogoRef } from "@/core/types";

export interface ViewerGroup {
  startupId: string;
  startupName: string;
  startupLogo: LogoRef | null;
  withdrawn: boolean;
  views: Array<{ roleId: string; roleTitle: string; what: "anonymized_summary" | "full_profile"; at: string }>;
}

const HIDDEN = [
  { icon: IconPerson, text: "Your name", theirs: "Their name" },
  { icon: IconMail, text: "Your Yale email", theirs: "Their Yale email" },
  { icon: IconBuilding, text: "Project and company names", theirs: "Project and company names" },
  { icon: IconLink, text: "Every link to your work", theirs: "Every link to their work" },
];

/**
 * Beside the card, on the night ground: a short list under a hairline, with no box of its own. `theirs` is for a
 * visitor reading someone else's card, so the list talks about the student.
 */
export function HiddenUntilApproved({ theirs = false }: { theirs?: boolean }) {
  return (
    <div className="border-t border-hairline pt-6">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <IconLock className="size-4 shrink-0 text-ink-3" />
        {theirs ? "What stays hidden until they approve" : "What stays hidden until you approve"}
      </p>
      <ul className="mt-4 space-y-2.5">
        {HIDDEN.map(({ icon: Icon, text, theirs: theirText }) => (
          <li key={text} className="flex items-center gap-3 text-ink-2">
            <Icon className="size-4 shrink-0 text-ink-3" />
            {theirs ? theirText : text}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-small text-ink-3">{theirs ? "Only the startup they approve gets these details." : "Only the startup you approve gets these details."}</p>
    </div>
  );
}

/** A section of its own under the card: two counts on the left, and one ruled row per startup on the right. */
export function PreviewViewers({ studentId, published, groups }: { studentId: string; published: boolean; groups: ViewerGroup[] }) {
  const sawAll = groups.filter((g) => g.views.some((v) => v.what === "full_profile")).length;
  return (
    <>
      <SectionHeading
        lead={
          published ? (
            "Every startup Patron sent your card to in a shortlist, newest first."
          ) : (
            <>
              You&apos;re not published, so Patron isn&apos;t matching you or sending your summary to anyone new.{" "}
              <Link href={`/student/${studentId}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
                Publish from Your work
              </Link>
            </>
          )
        }
      >
        Who has your summary
      </SectionHeading>
      {groups.length ? (
        <div className="mt-10 grid grid-cols-1 gap-y-10 md:mt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-12 xl:gap-x-16">
          <div className="grid grid-cols-2 gap-x-5 self-start md:gap-x-10">
            <Count value={groups.length} label={groups.length === 1 ? "Startup got your summary" : "Startups got your summary"} rule={1} i={2} />
            <Count value={sawAll} label="Saw your full profile" rule={1} i={3} />
          </div>
          <ul className="border-t border-hairline">
            {groups.map((g, index) => (
              <ViewerRow key={g.startupId} studentId={studentId} group={g} i={2 + Math.min(index, 6)} />
            ))}
          </ul>
        </div>
      ) : (
        // Nobody yet: one quiet line, with no pair of zeros standing over it.
        <Arrive i={2} className="mt-10 md:mt-12">
          <Slot as="p" className="px-5 py-6 text-ink-3">
            No startup has been sent your summary yet.
          </Slot>
        </Arrive>
      )}
    </>
  );
}

function ViewerRow({ studentId, group, i }: { studentId: string; group: ViewerGroup; i: number }) {
  const [act, pending, error] = useAct();
  const [confirm, setConfirm] = useState(false);
  return (
    <Arrive as="li" i={i} className="border-b border-hairline py-5">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-3">
          <StartupLogo name={group.startupName} logo={group.startupLogo} size={28} />
          <span className="truncate text-heading font-semibold text-ink">{group.startupName}</span>
        </p>
        {group.withdrawn ? (
          <Pill>Withdrawn</Pill>
        ) : confirm ? null : (
          <Button variant="danger" size="sm" onClick={() => setConfirm(true)}>
            Withdraw
          </Button>
        )}
      </div>
      <ul className="mt-2.5 space-y-2">
        {group.views.map((v) => (
          <li key={`${v.roleId}-${v.what}`} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="min-w-0 truncate text-ink-2">{v.roleTitle}</span>
            <span className="text-small text-ink-3">{timeAgo(v.at)}</span>
            {v.what === "full_profile" ? (
              <Pill tone="moss" className="ml-auto">
                Saw your full profile
              </Pill>
            ) : (
              <Pill className="ml-auto">Got your summary</Pill>
            )}
          </li>
        ))}
      </ul>
      <AnimatePresence initial={false}>
        {confirm && !group.withdrawn ? (
          <motion.div key="confirm" className="overflow-hidden" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, transition: fade }} transition={arrive}>
            <Strip tone="rust" className="mt-4 p-4">
              <p className="text-ink">
                Withdraw from {group.startupName}? They lose your card and never see you again.
              </p>
              <div className="mt-2.5 flex gap-1.5">
                <Button variant="danger" size="sm" disabled={pending} onClick={() => act(() => withdrawFromStartupAction(studentId, group.startupId), () => setConfirm(false))}>
                  {pending ? "Withdrawing" : "Yes, withdraw"}
                </Button>
                <Button variant="quiet" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
                  Keep
                </Button>
              </div>
              <ErrorNote>{error}</ErrorNote>
            </Strip>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {group.withdrawn ? <p className="mt-2 text-small text-ink-3">They can&apos;t see you anymore, even anonymously.</p> : null}
    </Arrive>
  );
}
