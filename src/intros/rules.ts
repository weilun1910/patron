/** Pure intro rules: the five-active cap, stage order and closing conditions. */
import type { Intro } from "../core/types";
import { INTRO_CAP } from "../match/eligibility";

export { INTRO_CAP };

export const STAGES: Intro["stage"][] = ["none", "conversation", "interviewed", "offer", "hired"];

export function stageRank(s: Intro["stage"]): number {
  return STAGES.indexOf(s);
}

/** The furthest of two stages (outcomes only move forward). */
export function furthest(a: Intro["stage"], b: Intro["stage"]): Intro["stage"] {
  return stageRank(b) > stageRank(a) ? b : a;
}

export function isActive(i: Pick<Intro, "status">): boolean {
  return i.status === "approved";
}

export class IntroCapError extends Error {
  constructor() {
    super(`You already have ${INTRO_CAP} active introductions. Close one before approving another.`);
    this.name = "IntroCapError";
  }
}

/** Throws IntroCapError when approving one more would pass the cap. `activeOthers` excludes the intro being approved. */
export function assertCanApprove(activeOthers: number): void {
  if (activeOthers >= INTRO_CAP) throw new IntroCapError();
}

export class NotApprovedError extends Error {
  constructor() {
    super("The student has not approved this introduction.");
    this.name = "NotApprovedError";
  }
}

export function assertApproved(i: Pick<Intro, "status">): void {
  if (i.status !== "approved") throw new NotApprovedError();
}

/** "Sapien, a Series A enterprise finance startup, wants to meet you." */
export function introMessage(s: { name: string; stage: string; industry: string; oneLiner: string }): string {
  const stage = { pre_seed: "pre-seed", seed: "seed-stage", series_a: "Series A", series_b: "Series B", growth: "growth-stage" }[s.stage] ?? "";
  const raw = s.industry.trim();
  const industry = /^[A-Z]{2}/.test(raw) ? raw : raw.charAt(0).toLowerCase() + raw.slice(1);
  const article = /^[aeiou]/i.test(stage || industry) ? "an" : "a";
  return `${s.name}, ${article} ${[stage, industry].filter(Boolean).join(" ")} startup, wants to meet you.`;
}
