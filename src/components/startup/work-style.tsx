"use client";

/**
 * "What it's like here": up to three practices from the shared list, each true now or intended, with the last time it
 * happened, and one line on what isn't for everyone. Students read it when this startup asks to meet them.
 */
import { useState } from "react";
import { updateWorkStyleAction } from "@/app/actions";
import type { WorkStyle } from "@/core/types";
import { Button } from "../ui";
import { Drawer, ErrorNote, useAct } from "../ui-client";
import { Panel } from "../kit/tool";
import { PracticeList } from "../practice-list";
import { WorkStyleFields } from "./work-style-fields";

export function WorkStylePanel({ startupId, saved, canEdit }: { startupId: string; saved: WorkStyle | null; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <Panel
      i={3}
      title="What it’s like here"
      hint="Students see this when you request an intro."
      aside={canEdit ? <Button size="sm" variant="secondary" aria-haspopup="dialog" onClick={() => setEditing(true)}>{saved ? "Edit" : "Add"}</Button> : undefined}
    >
      {saved ? (
        <>
          <PracticeList practices={saved.practices} />
          {saved.notFor ? (
            <div className={saved.practices.length ? "mt-4 border-t border-hairline pt-3" : undefined}>
              <p className="text-label text-ink-3">What isn’t for everyone</p>
              <p className="mt-1 wrap-anywhere text-small text-ink">{saved.notFor}</p>
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-small text-ink-2">You haven’t added this yet. It takes about a minute.</p>
      )}
      <Drawer open={editing} onClose={() => setEditing(false)} title="What it’s like here">
        {editing ? <WorkStyleForm startupId={startupId} saved={saved} onDone={() => setEditing(false)} /> : null}
      </Drawer>
    </Panel>
  );
}

function WorkStyleForm({ startupId, saved, onDone }: { startupId: string; saved: WorkStyle | null; onDone: () => void }) {
  const [act, busy, error] = useAct();
  const [value, setValue] = useState<WorkStyle>(saved ?? { practices: [], notFor: "" });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        act(() => updateWorkStyleAction(startupId, value), onDone);
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-6">
        <WorkStyleFields value={value} onChange={setValue} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant="primary">{busy ? "Saving" : "Save"}</Button>
          <Button size="sm" variant="quiet" onClick={onDone}>Cancel</Button>
        </div>
      </fieldset>
      <div aria-live="polite"><ErrorNote>{error}</ErrorNote></div>
    </form>
  );
}
