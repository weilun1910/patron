"use client";

/**
 * The right-hand column of "What startups see": what stays hidden, and every startup Patron has sent
 * the student's card to, with a one-step way to withdraw from any of them. A row is written when a search
 * puts the student on a shortlist, so the wording says "got", not "saw": the founder may not have read it yet.
 */
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconBuilding, IconLink, IconLock, IconMail, IconPerson } from "../icons";
import { withdrawFromStartupAction } from "@/app/actions";
import { Button, Card, Pill, timeAgo } from "../ui";
import { Raised } from "../kit";
import { Tile } from "../kit/tool";
import { StatusLine } from "../kit/student";
import { ErrorNote, arrive, fade, useAct } from "../ui-client";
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

/** `theirs` is for a visitor reading someone else's card, so the list talks about the student. */
export function HiddenUntilApproved({ theirs = false }: { theirs?: boolean }) {
  return (
    <Card as="section" className="p-5">
      <h2 className="flex items-center gap-2 text-small font-semibold text-ink">
        <IconLock className="size-3.5 shrink-0 text-ink-3" />
        {theirs ? "What stays hidden until they approve" : "What stays hidden until you approve"}
      </h2>
      <ul className="mt-3 space-y-2">
        {HIDDEN.map(({ icon: Icon, text, theirs: theirText }) => (
          <li key={text} className="flex items-center gap-2.5 text-small text-ink-2">
            <Icon className="size-3.5 shrink-0 text-ink-3" />
            {theirs ? theirText : text}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-label text-ink-3">{theirs ? "Only the startup they approve gets these details." : "Only the startup you approve gets these details."}</p>
    </Card>
  );
}

/**
 * Who has the card: two counts in a tile, and under it a row per startup with the way to withdraw. With nobody yet
 * there is nothing to count, so it is one flat note.
 */
export function PreviewViewers({ studentId, published, groups }: { studentId: string; published: boolean; groups: ViewerGroup[] }) {
  const sawAll = groups.filter((g) => g.views.some((v) => v.what === "full_profile")).length;
  const notPublished = (
    <>
      You&apos;re not published, so Patron isn&apos;t matching you or sending your summary to anyone new.{" "}
      <Link href={`/student/${studentId}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
        Publish from Your work
      </Link>
    </>
  );
  if (!groups.length) {
    return (
      <Card as="section" className="p-5">
        <h2 className="flex items-center gap-2 text-small font-semibold text-ink">
          <IconBuilding className="size-3.5 shrink-0 text-ink-3" />
          Who has your summary
        </h2>
        {published ? null : <p className="mt-2 text-small text-ink-2">{notPublished}</p>}
        <p className="mt-2 text-small text-ink-3">No startup has been sent your summary yet.</p>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      <Tile
        title="Who has your summary"
        icon={<IconBuilding className="size-4" />}
        stats={[
          { value: groups.length, label: groups.length === 1 ? "startup got it" : "startups got it" },
          { value: sawAll, label: "saw your full profile" },
        ]}
      />
      <Raised as="section" className="overflow-hidden">
        {published ? (
          <p className="px-5 pb-3 pt-3.5 text-label text-ink-3">Every startup Patron sent your card to in a shortlist, newest first.</p>
        ) : (
          <div className="p-3">
            <StatusLine as="p" className="px-3 py-2.5 text-small">
              {notPublished}
            </StatusLine>
          </div>
        )}
        <ul className="divide-y divide-hairline border-t border-hairline">
          {groups.map((g) => (
            <ViewerRow key={g.startupId} studentId={studentId} group={g} />
          ))}
        </ul>
      </Raised>
    </div>
  );
}

function ViewerRow({ studentId, group }: { studentId: string; group: ViewerGroup }) {
  const [act, pending, error] = useAct();
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="px-5 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2.5">
          <StartupLogo name={group.startupName} logo={group.startupLogo} size={24} />
          <span className="truncate font-medium text-ink">{group.startupName}</span>
        </p>
        {group.withdrawn ? (
          <Pill>Withdrawn</Pill>
        ) : confirm ? null : (
          <Button variant="danger" size="sm" onClick={() => setConfirm(true)}>
            Withdraw
          </Button>
        )}
      </div>
      <ul className="mt-1.5 space-y-1.5">
        {group.views.map((v) => (
          <li key={`${v.roleId}-${v.what}`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 truncate text-small text-ink-2">{v.roleTitle}</span>
            <span className="text-label text-ink-4">{timeAgo(v.at)}</span>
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
            <StatusLine tone="rust" className="mt-3 p-3">
              <p className="text-small text-ink">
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
            </StatusLine>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {group.withdrawn ? <p className="mt-1.5 text-label text-ink-3">They can&apos;t see you anymore, even anonymously.</p> : null}
    </li>
  );
}
