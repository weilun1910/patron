"use client";

/**
 * The line on a visitor's own copy of a sample startup (src/core/sample-copies.ts): whose it is, and Start over, which
 * deletes everything done in the copy and opens a fresh one. Someone who isn't the visitor, like the admin opening it
 * from the admin page, gets the line without Start over.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { startOverAction } from "@/app/actions";
import { IconLayers, IconRefresh } from "../icons";
import { Button } from "../ui";
import { ErrorNote, arrive, fade } from "../ui-client";

/** What Next's `redirect()` rejects an action call with (its `isRedirectError`, which isn't a public export). */
function isRedirect(e: unknown): boolean {
  return typeof e === "object" && e !== null && "digest" in e && typeof e.digest === "string" && e.digest.startsWith("NEXT_REDIRECT");
}

export function CopyNote({ startupId, name, mine }: { startupId: string; name: string; mine: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // When it works, the action redirects to the fresh copy, and the router is already on its way there when the call
  // settles (with Next's redirect error, which isn't a problem to show). This page goes with it, so `pending` stays.
  const startOver = async () => {
    setPending(true);
    setError(null);
    try {
      await startOverAction(startupId);
    } catch (e) {
      if (isRedirect(e)) return;
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setPending(false);
    }
  };

  return (
    <div className="mt-5 max-w-[720px] rounded-control border border-hairline bg-surface px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex min-w-0 items-start gap-2 text-small text-ink-2">
          <IconLayers className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
          <span>{mine ? `This is your own copy of the sample startup ${name}. Nobody else sees what you do in it.` : `This is a visitor's own copy of the sample startup ${name}. Only they and you can open it.`}</span>
        </p>
        {confirm || !mine ? null : (
          <Button variant="quiet" size="sm" onClick={() => setConfirm(true)}>
            <IconRefresh className="size-3.5" />
            Start over
          </Button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {confirm ? (
          <motion.div key="confirm" className="overflow-hidden" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, transition: fade }} transition={arrive}>
            <div className="mt-2.5 border-t border-hairline pt-2.5">
              <p className="text-small text-ink">Start over? Your roles, searches and intro requests in this copy get deleted, and you get a fresh copy of {name}.</p>
              <div className="mt-2.5 flex gap-1.5">
                <Button variant="danger" size="sm" disabled={pending} onClick={startOver}>
                  {pending ? "Starting over" : "Yes, start over"}
                </Button>
                <Button variant="quiet" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
                  Keep this copy
                </Button>
              </div>
              <ErrorNote>{error}</ErrorNote>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
