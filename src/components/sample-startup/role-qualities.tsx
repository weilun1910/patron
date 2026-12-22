"use client";

import Link from "next/link";
import { Panel } from "@/components/kit/tool";
import type { SampleRoleState, SampleState } from "@/core/patron-sample";
import { changeSample } from "../sample/store";
import { candidateLink, isEditedRole, isSampleRole, resetRequirements, setQualities } from "../sample/workflow";
import { Button } from "../ui";
import { roleQualities } from "./model";
import { QualityControls } from "./quality-controls";

export type SaveSample = (change: (state: SampleState) => SampleState) => void;

export function Requirements({ role, save = changeSample }: { role: SampleRoleState; save?: SaveSample }) {
  const qualities = roleQualities(role);
  return <div className="space-y-3">
    <p className="text-small text-ink-2">
      {role.searched ? "Changes update the shortlist immediately. " : ""}
      Required qualities need some evidence. Must haves need solid evidence.
    </p>
    <QualityControls qualities={qualities} onChange={(next) => save((s) => setQualities(s, role.id, next))} />
    {qualities.some((q) => q.id.startsWith("custom-") || q.id === "legacy-r1") &&
      <p className="text-small text-ink-2">Patron has no recorded evidence for new wording in this sample. You can change its priority or bring back the original description.</p>}
    {isEditedRole(role) && <Button variant="quiet" size="sm" onClick={() => save((s) => resetRequirements(s, role.id))}>
      {isSampleRole(role) ? "Restore sample description and priorities" : "Restore original post and sample priorities"}
    </Button>}
  </div>;
}

export function RoleQualities({ state, role = state.roles[0], save }: { state: SampleState; role?: SampleRoleState; save?: SaveSample }) {
  return <Panel title="What Patron learned from your role" hint={role.title}>
    <Requirements role={role} save={save} />
    <Link href={`/sample/startups?tab=roles${candidateLink(role.id)}`} className="mt-4 inline-flex self-start rounded-control border border-line px-4 py-2 text-small font-medium text-ink hover:border-ink-3">
      {role.searched ? "View updated shortlist" : "Review draft"}
    </Link>
  </Panel>;
}
