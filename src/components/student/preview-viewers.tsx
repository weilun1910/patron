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
  { icon: IconPerson, text: "Your name" },
  { icon: IconMail, text: "Your Yale email" },
  { icon: IconBuilding, text: "Project and company names" },
  { icon: IconLink, text: "Every link to your work" },
];

export function HiddenUntilApproved() {
  return (
    <Card className="p-5">
      <p className="flex items-center gap-1.5 text-small font-semibold text-ink">
        <IconLock className="size-3.5 text-ink-3" />
        What stays hidden until you approve
      </p>
      <ul className="mt-3 space-y-2">
        {HIDDEN.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-2.5 text-small text-ink-2">
            <Icon className="size-3.5 shrink-0 text-ink-3" />
            {text}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-label text-ink-3">Only the startup you approve gets these details.</p>
    </Card>
  );
}

export function PreviewViewers({ studentId, published, groups }: { studentId: string; published: boolean; groups: ViewerGroup[] }) {
  return (
    <Card className="p-5">
      <p className="text-small font-semibold text-ink">Who has your summary</p>
      {published ? (
        <p className="text-label text-ink-3">Every startup Patron sent your card to in a shortlist, newest first.</p>
      ) : (
        <p className="mt-1.5 rounded-control bg-sunken px-3 py-2 text-small text-ink-2">
          You&apos;re not published, so Patron isn&apos;t matching you or sending your summary to anyone new.{" "}
          <Link href={`/student/${studentId}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
            Publish from Your work
          </Link>
        </p>
      )}
      {groups.length ? (
        <ul className="mt-3 divide-y divide-hairline">
          {groups.map((g) => (
            <ViewerRow key={g.startupId} studentId={studentId} group={g} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-small text-ink-3">No startup has been sent your summary yet.</p>
      )}
    </Card>
  );
}

function ViewerRow({ studentId, group }: { studentId: string; group: ViewerGroup }) {
  const [act, pending, error] = useAct();
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="py-3.5 first:pt-1 last:pb-0">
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
            <div className="mt-3 rounded-control border border-rust/25 bg-rust-soft/50 p-3">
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
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {group.withdrawn ? <p className="mt-1.5 text-label text-ink-3">They can&apos;t see you anymore, even anonymously.</p> : null}
    </li>
  );
}
