"use client";

import { useState } from "react";
import { InterviewTime, ProposalForm } from "../scheduling/proposal-form";
import type { InterviewProposal } from "../scheduling/proposal";
import { Button, LinkButton } from "../ui";
import { demoHref } from "./links";
import { type Act } from "./parts";
import { acceptInterview, founderSees, proposeInterview, type DemoState, type PostedRole } from "./state";
import { nextWeekday, type Side } from "./interviews";

type Props = { state: DemoState; role: PostedRole; side: Side; act: Act };

export function Schedule({ state, role, side, act }: Props) {
  const [preset, setPreset] = useState(() => nextWeekday());
  const [error, setError] = useState("");
  if (founderSees(state, role.id) !== "revealed") return null;
  const startup = side === "startup";
  const other = startup ? demoHref("student", "intros", "maya", role.id) : demoHref("startup", "role", "maya", role.id);
  const current = state.interviews[role.id];
  if (!startup && !current) return null;
  const mine = current?.from === side;
  const accepted = current?.status === "accepted";
  const propose = (proposal: InterviewProposal) => {
    const result = act((s) => proposeInterview(s, role.id, side, proposal, current?.startsAt));
    const saved = result.interviews[role.id];
    if (saved?.startsAt !== proposal.startsAt || saved.from !== side) {
      setPreset(nextWeekday());
      setError("That time is no longer available. Choose a different time.");
    } else setError("");
  };
  const accept = () => {
    const result = act((s) => acceptInterview(s, role.id, side, current.startsAt));
    setError(result.interviews[role.id]?.status === "accepted" ? "" : "That time is no longer available. Suggest another time.");
  };

  return (
    <section aria-label="Interview" className="mt-4 border-t border-hairline pt-4 text-small">
      <div role="status">
        <h3 className="font-semibold text-ink">
          {accepted ? "Interview confirmed" : current ? mine ? "Interview time proposed" : "Does this time work for you?" : "Propose a 30-minute interview"}
        </h3>
        <p className="mt-1 break-words text-body text-ink"><InterviewTime proposal={current ?? preset} /></p>
      </div>
      <div className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-1">
        {!current ? (
          <Button className="min-h-11" variant="primary" onClick={() => propose(preset)}>Propose time</Button>
        ) : accepted ? (
          <>
            <LinkButton className="min-h-11" variant="primary" href="/demo/ocs">See what Yale OCS sees</LinkButton>
            <LinkButton className="min-h-11" href={other}>{startup ? "View as the student" : "View as the startup"}</LinkButton>
          </>
        ) : mine ? (
          <LinkButton className="min-h-11" href={other} variant="primary">{startup ? "Respond as the student" : "Respond as the startup"}</LinkButton>
        ) : (
          <Button className="min-h-11" variant="approve" onClick={accept}>Accept time</Button>
        )}
        {!accepted && (
          <details key={current?.startsAt ?? "new"} className="min-w-0 open:w-full">
            <summary className="min-h-11 cursor-pointer py-3 font-medium text-ember hover:text-ember-ink">{current ? "Suggest another time" : "Choose another time"}</summary>
            <ProposalForm inline role={role.title} onPropose={propose} />
          </details>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-rust">{error}</p>}
      <p className="mt-2 text-label text-ink-3">This stays in your browser. Patron won’t send an email or calendar invite.</p>
    </section>
  );
}
