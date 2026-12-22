"use client";

/**
 * Two standing settings beside the preferences form: whether updates apply on their own,
 * and whether startups can find the student at all.
 */
import Link from "next/link";
import { useState } from "react";
import { setAutoApplyAction, setPublishedAction } from "@/app/actions";
import { ErrorNote, Toggle, useAct } from "../ui-client";
import { Raised } from "../kit";

export function PreferencesSwitches({ studentId, published, autoApply, hasWork }: { studentId: string; published: boolean; autoApply: boolean; hasWork: boolean }) {
  return (
    <div className="space-y-4 lg:sticky lg:top-[76px]">
      {/* Keyed on the stored value, so a refresh after saving starts each card from the truth. */}
      <SwitchCard
        key={`auto-${autoApply}`}
        title="Keep my profile current"
        initial={autoApply}
        body={(on) => (on ? "When Patron finds something new in your sources, it adds it to your profile without asking." : "When Patron finds something new in your sources, it shows up as a suggestion under Your work and you decide whether to add it.")}
        save={(on) => setAutoApplyAction(studentId, on)}
      />
      <SwitchCard
        key={`pub-${published}`}
        title="Open to matching"
        initial={published}
        lockedOff={!hasWork}
        body={(on) =>
          on
            ? "Patron can match you to startups, and they can read your anonymous summary. Your name stays hidden until you approve an intro."
            : "Patron stops matching you, and no new startup gets your summary. Startups you already said yes to keep the contact details you shared."
        }
        save={(on) => setPublishedAction(studentId, on)}
        footer={
          !published && !hasWork ? (
            <p className="mt-3 text-label text-ink-3">
              Include at least one piece of work in matching before you publish.{" "}
              <Link href={`/student/${studentId}`} className="font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
                Go to Your work
              </Link>
            </p>
          ) : null
        }
      />
    </div>
  );
}

function SwitchCard({
  title,
  initial,
  body,
  save,
  lockedOff,
  footer,
}: {
  title: string;
  initial: boolean;
  body: (on: boolean) => string;
  save: (on: boolean) => Promise<void>;
  lockedOff?: boolean;
  footer?: React.ReactNode;
}) {
  const [act, pending, error] = useAct();
  const [on, setOn] = useState(initial);
  const change = (next: boolean) => {
    setOn(next);
    act(async () => {
      try {
        await save(next);
      } catch (e) {
        setOn(!next);
        throw e;
      }
    });
  };
  return (
    <Raised className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-small font-semibold text-ink">{title}</p>
          <p className="mt-1 text-small text-ink-2">{body(on)}</p>
        </div>
        <Toggle on={on} onChange={change} label={title} disabled={pending || (lockedOff && !on)} />
      </div>
      {footer}
      <ErrorNote>{error}</ErrorNote>
    </Raised>
  );
}
