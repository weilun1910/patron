import type { PilotRole } from "./pilot-auth";

export const SAMPLE_EMAIL = "jane.doe@yale.edu";
export const sampleEmail = (value: unknown) => typeof value === "string" && value.trim().toLowerCase() === SAMPLE_EMAIL;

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
};

export const INITIAL_SAMPLE: SampleState = {
  published: true,
  openTo: "Internship",
  intro: "requested",
  roleTitle: "Product engineering intern",
  requirement: "Built a web application used by other people",
  noteOn: true,
  sources: ["Clinic scheduling app", "Accessibility field study"],
};
