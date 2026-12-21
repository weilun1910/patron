"use client";

import { useState, useSyncExternalStore } from "react";
import { Button, TextInput } from "@/components/ui";
import { makeProposal, proposalLabel, schedulingEmail, type InterviewProposal } from "./proposal";

const subscribeZone = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverZone = () => "UTC";

/** Use the offset for the interview date, including daylight saving. Keep the full zone available on hover. */
export function InterviewTime({ proposal }: { proposal: InterviewProposal }) {
  const label = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: proposal.timeZone,
  }).format(new Date(proposal.startsAt));
  return <time dateTime={proposal.startsAt} title={proposalLabel(proposal)}>{label}</time>;
}

export function ProposalForm({ role, email, onPropose, inline = false }: {
  inline?: boolean;
  role: string;
  email?: string;
  onPropose?: (proposal: InterviewProposal) => void;
}) {
  const [time, setTime] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const zone = useSyncExternalStore(subscribeZone, browserZone, serverZone);
  return <form className={inline ? "space-y-3 pb-2" : "mt-4 space-y-3 border-t border-hairline pt-4"} onSubmit={(e) => {
    e.preventDefault();
    const proposal = makeProposal(time, Date.now(), zone);
    if (!proposal) { setError("Choose a future date and time."); setDraft(null); return; }
    setError("");
    if (onPropose) onPropose(proposal);
    else if (email) setDraft(schedulingEmail(email, role, proposal));
  }}>
    {!inline && (
      <>
        <p className="font-semibold text-ink">Schedule a conversation</p>
        <p className="text-small text-ink-2">
          {onPropose
            ? "Propose a 30-minute time. The candidate can confirm it in the sample. No email or calendar invite goes out."
            : "Propose a 30-minute time. The candidate can confirm or suggest another."}
        </p>
      </>
    )}
    <label className="block max-w-sm text-small font-medium">Date and time ({zone.replaceAll("_", " ")})
      <TextInput type="datetime-local" className="mt-1 min-w-0 max-w-full" value={time} onChange={(e) => { setTime(e.target.value); setDraft(null); }} required />
    </label>
    {error && <p role="alert" className="text-small text-rust">{error}</p>}
    {draft
      ? <a className="inline-flex rounded-full border border-line px-4 py-2 text-small font-medium text-ink" href={draft}>Open email draft</a>
      : <Button className="min-h-11" type="submit">{onPropose ? "Propose time" : "Prepare email draft"}</Button>}
    {!onPropose && draft && <p className="text-small text-ink-3">Send the draft from your email app. Patron does not send it automatically.</p>}
  </form>;
}
