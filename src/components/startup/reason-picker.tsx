"use client";

/** A founder's reason: a dropdown, with a text box only for "Other". The reasons are in src/learning/reasons.ts. */
import { useState } from "react";
import type { ReasonMoment } from "@/learning/lines";
import { isPicked, reasonsFor } from "@/learning/reasons";
import { SelectOrOther } from "../select-or-other";

export function ReasonPicker({ id, moment, value, onChange }: { id: string; moment: ReasonMoment; value: string; onChange: (reason: string) => void }) {
  return <SelectOrOther id={id} options={reasonsFor(moment)} empty="Choose a reason" value={value} onChange={onChange} maxLength={400} placeholder="One line is enough." />;
}

/** The founder's reason while they choose it. Switching between yes and no drops a reason picked for the other one. */
export function useReason(initial = "") {
  const [reason, setReason] = useState(initial);
  return { reason, setReason, dropPicked: () => setReason((r) => (isPicked(r) ? "" : r)) };
}
