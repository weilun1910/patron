import type { PilotRole } from "./pilot-auth";

export const SAMPLE_EMAILS: Record<PilotRole, string> = {
  students: "jane.doe@yale.edu",
  startups: "john.doe@patron.com",
  ocs: "jack.doe@yale.edu",
};

export function sampleRole(value: unknown): PilotRole | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return (Object.keys(SAMPLE_EMAILS) as PilotRole[]).find((role) => SAMPLE_EMAILS[role] === email) ?? null;
}

/** Accept the displayed sample username on the login form. Authentication policy still uses sampleRole. */
export function sampleLoginRole(value: unknown): PilotRole | null {
  if (typeof value !== "string") return null;
  const input = value.trim().toLowerCase();
  const full = sampleRole(input);
  if (full) return full;
  if (input.includes("@")) return null;
  return (Object.keys(SAMPLE_EMAILS) as PilotRole[]).find((role) => SAMPLE_EMAILS[role].split("@")[0] === input) ?? null;
}

export const SAMPLE_TABS: Record<PilotRole, readonly string[]> = {
  students: ["work", "preview", "intros", "preferences"],
  startups: ["roles", "intros", "learned"],
  ocs: ["overview", "activity"],
};

export type SampleState = {
  published: boolean;
  openTo: string;
  intro: "requested" | "approved" | "declined";
  roleTitle: string;
  requirement: string;
  noteOn: boolean;
  sources: string[];
  excludedSources: string[];
  excludedWork: string[];
};

export const INITIAL_SAMPLE: SampleState = {
  published: true,
  openTo: "Internship",
  intro: "requested",
  roleTitle: "Product Engineer",
  requirement: "Has built and shipped a web app that real people use",
  noteOn: true,
  sources: ["clinic-scheduler (GitHub repo)", "Personal site", "Resume.pdf", "Note on a summer job"],
  excludedSources: [],
  excludedWork: [],
};

/** Restore sources removed in older samples as switched-off sources. */
export function parseSampleState(value: string): SampleState {
  const saved = JSON.parse(value) as Partial<SampleState>;
  const state = { ...INITIAL_SAMPLE, ...saved };
  if (!saved.excludedSources && Array.isArray(saved.sources)) {
    const defaults = INITIAL_SAMPLE.sources;
    const extras = saved.sources.filter((source) => !defaults.includes(source));
    state.sources = [...defaults, ...extras];
    state.excludedSources = defaults.flatMap((source, index) => saved.sources!.includes(source) ? [] : [`s${index + 1}`]);
  }
  return state;
}
