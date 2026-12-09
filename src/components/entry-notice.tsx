"use client";

/**
 * Shown once to everyone who opens Patron, until they close it: this is a student project, not a real hiring
 * service. The sample startups are real companies, so the notice also says they aren't part of it.
 * The choice is kept in the browser, so the notice comes back on a new device.
 */
import { useEffect, useState } from "react";
import { Button } from "./ui";

const SEEN = "patron.notice.student-project";

export function EntryNotice() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = window.localStorage.getItem(SEEN) === "1";
    } catch {}
    if (seen) return;
    const t = setTimeout(() => setOpen(true), 0);
    return () => clearTimeout(t);
  }, []);

  if (!open) return null;
  const close = () => {
    try {
      window.localStorage.setItem(SEEN, "1");
    } catch {}
    setOpen(false);
  };

  return (
    <aside role="note" aria-label="About this site" className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-[640px] flex-col gap-3 rounded-card border border-line bg-raised p-4 shadow-lift sm:flex-row sm:items-center sm:gap-5">
      <div className="min-w-0">
        <p className="text-small font-semibold text-ink">Patron is a student project, not a real hiring service.</p>
        <p className="mt-0.5 text-small text-ink-2">The sample startups are real companies whose public job posts we used as examples. They aren&apos;t involved, and the sample students are made up.</p>
      </div>
      <Button type="button" variant="primary" onClick={close} className="shrink-0 self-start sm:self-center">
        Got it
      </Button>
    </aside>
  );
}
