"use client";

import { useState } from "react";
import { updateStartupAction } from "@/app/actions";
import { Stage } from "@/core/types";
import type { StartupDetailPatch } from "@/core/startup-details";
import { Button, Field, TextInput, inputClass, stageWord } from "../ui";
import { Drawer, ErrorNote, useAct } from "../ui-client";

interface Details {
  startupId: string;
  name: string;
  oneLiner: string;
  stage: Stage;
}

export function EditStartup(props: Details) {
  const [editing, setEditing] = useState<Details | null>(null);
  return (
    <>
      <Button size="sm" variant="secondary" aria-haspopup="dialog" onClick={() => setEditing({ ...props })}>Edit details</Button>
      <Drawer open={!!editing} onClose={() => setEditing(null)} title="Edit startup details">
        {editing && <DetailsForm initial={editing} onDone={() => setEditing(current => current === editing ? null : current)} />}
      </Drawer>
    </>
  );
}

function DetailsForm({ initial, onDone }: { initial: Details; onDone: () => void }) {
  const [act, busy, error] = useAct();
  const [name, setName] = useState(initial.name);
  const [oneLiner, setOneLiner] = useState(initial.oneLiner);
  const [stage, setStage] = useState(initial.stage);
  const changes: StartupDetailPatch = {};
  if (name.trim() !== initial.name) changes.name = name.trim();
  if (oneLiner.trim() !== initial.oneLiner) changes.oneLiner = oneLiner.trim();
  if (stage !== initial.stage) changes.stage = stage;

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      act(() => updateStartupAction(initial.startupId, changes), onDone);
    }}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <Field label="Company name">
          <TextInput value={name} required onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="What you do, in one line">
          <TextInput value={oneLiner} required minLength={8} maxLength={140} onChange={(event) => setOneLiner(event.target.value)} />
        </Field>
        <Field label="Stage">
          <select className={inputClass} value={stage} onChange={(event) => setStage(event.target.value as Stage)}>
            {Stage.options.map((value) => <option key={value} value={value}>{stageWord(value)}</option>)}
          </select>
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant="primary" disabled={Object.keys(changes).length === 0}>{busy ? "Saving" : "Save changes"}</Button>
          <Button size="sm" variant="quiet" onClick={onDone}>Cancel</Button>
        </div>
      </fieldset>
      <div aria-live="polite"><ErrorNote>{error}</ErrorNote></div>
    </form>
  );
}
