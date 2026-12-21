/** The sample company and the student's own choices. The pilot supplies the vocabulary and matching rules. */
import type { Activity, Practice, WorkStyle } from "@/core/types";
import { cleanActivities, wantsToSave, withinFirstAsked } from "@/core/activities";
import { cleanPicks, NOT_FOR_OPTIONS } from "@/core/practices";
import { EVIDENCE, WORK_IDS } from "../home/sample";
import type { MayaVisible } from "./reveal";

export const SAMPLE_WORK: Activity[] = ["building", "customers"];
export const SAMPLE_STYLE: WorkStyle = {
  practices: [
    { id: "hybrid", status: "now", example: "We spend two days a week together in New York." },
    { id: "own_projects", status: "now", example: "The engineer who sat with the front desk also shipped the fix." },
    { id: "regular_mentoring", status: "intended", example: "" },
  ],
  notFor: NOT_FOR_OPTIONS[0],
};

export interface DemoFit {
  activities: Activity[];
  priorities: Practice[];
  dealbreakers: Practice[];
  pins: string[];
}

export const INITIAL_FIT: DemoFit = {
  activities: ["building", "customers"],
  priorities: ["regular_mentoring", "own_projects"],
  dealbreakers: [],
  pins: [],
};

export function readFit(value: Partial<DemoFit>): DemoFit {
  return {
    activities: cleanActivities(value.activities),
    ...cleanPicks(Array.isArray(value.priorities) ? value.priorities : [], value.dealbreakers),
    pins: Object.values(WORK_IDS).filter((id) => Array.isArray(value.pins) && value.pins.includes(id)),
  };
}

/** As in the pilot, changing the role after a search cannot expose another of the student's picks. */
export function sharedWork(wanted: Activity[], role: { activities: Activity[]; firstAsked: Activity[] }): Activity[] {
  const now = wantsToSave(wanted, role.activities);
  return now ? withinFirstAsked(now, { asked: role.firstAsked, shared: [] }).shared : [];
}

// Each prewritten anonymous line has to have a quote from a source the student still allows.
const PINNED = [
  { work: WORK_IDS.scheduler, evidence: "e1", text: "Shipped scheduling software that clinics use to run shifts." },
  { work: WORK_IDS.scheduler, evidence: "e4", text: "Watched volunteers use a scheduling tool and recorded where they got stuck." },
  { work: WORK_IDS.scheduler, evidence: "e10", text: "Describes building a scheduling tool for free clinics." },
  { work: WORK_IDS.study, evidence: "e6", text: "Measured how often readers agreed when tagging clinical notes." },
  { work: WORK_IDS.study, evidence: "e11", text: "Describes testing a way to tag clinical notes for a course." },
  { work: WORK_IDS.endowment, evidence: "e8", text: "Describes rebuilding a quarterly report as a spreadsheet model." },
  { work: WORK_IDS.endowment, evidence: "e12", text: "Describes rebuilding a quarterly report during a summer job." },
];

export function pinnedLines(pins: string[], visible: MayaVisible, revealed: boolean) {
  return pins.flatMap((id) => {
    const work = visible.work.find((w) => w.id === id);
    if (!work) return [];
    for (const line of PINNED) {
      if (line.work !== id) continue;
      const evidence = EVIDENCE.find((e) => e.id === line.evidence);
      if (!evidence?.quote || !visible.quotes.has(evidence.quote)) continue;
      return [{ text: line.text, title: revealed ? work.label : null, quote: revealed ? evidence.quote : null }];
    }
    return [];
  });
}
