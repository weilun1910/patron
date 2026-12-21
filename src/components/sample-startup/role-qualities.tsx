"use client";

import Link from "next/link";
import { Panel } from "@/components/kit/tool";
import { startupEdits, type DashboardState } from "./workspace";
import { QualityControls } from "./quality-controls";

export function RoleQualities({ state, save }: { state: DashboardState; save: (patch: Partial<DashboardState>) => void }) {
  const edits = startupEdits(state);
  return <Panel title="What Patron learned from your role" hint="Changes update the sample shortlist immediately. Required qualities need some sign. Must haves need solid evidence.">
    <QualityControls qualities={edits.qualities} onChange={(qualities) => save({ startupEdits: { ...edits, qualities } })} />
    <Link href="/sample/startups?tab=roles" className="mt-4 inline-flex self-start rounded-full border border-line px-4 py-2 text-small font-medium text-ink hover:border-ink-3">View updated shortlist</Link>
  </Panel>;
}
