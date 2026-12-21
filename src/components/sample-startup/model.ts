import type { Requirement } from "@/core/types";
import { runSample } from "@/components/home/walkthrough";
import { CANDIDATES, POST_LINES, REQUIREMENTS } from "@/components/home/sample";

export type Priority = "not_required" | "nice" | "required" | "must";
export type Quality = { id: string; text: string; priority: Priority; weight: number };
export type CandidateDecision = { verdict?: "interview" | "pass"; intro?: "requested" | "approved" | "declined" };
export type StartupEdits = {
  description: string;
  qualities: Quality[];
  decisions: Record<string, CandidateDecision>;
};

export const INITIAL_DESCRIPTION = POST_LINES.slice(0, 4).map((line) => line.text).join("\n");
export const INITIAL_QUALITIES: Quality[] = REQUIREMENTS.map((r) => ({
  id: r.id, text: r.text, priority: r.kind === "must" ? "must" : "nice", weight: r.weight,
}));

/** The sample uses the same fixed evidence as the walkthrough. Changed wording needs a fresh ID. */
export function qualitiesFromDescription(description: string, previous: Quality[]): Quality[] {
  const lines = description.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map((line) => line.trim().replace(/^[-*•]\s*/, "")).filter(Boolean).slice(0, 8);
  return [...new Set(lines)].map((line, i) => {
    const original = POST_LINES.slice(0, 4).findIndex((post) => post.text === line);
    const text = original >= 0 ? REQUIREMENTS[original].text : line;
    const existing = previous.find((q) => q.text === text) ?? INITIAL_QUALITIES.find((q) => q.text === text);
    if (existing) return existing;
    // A stable content key keeps an edited line from inheriting another line's evidence.
    let hash = 2166136261;
    for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return { id: `custom-${(hash >>> 0).toString(36)}-${i}`, text, priority: "nice", weight: 2 };
  });
}

export function scoringRequirements(qualities: Quality[]): Requirement[] {
  return qualities.filter((q) => q.priority !== "not_required").map((q) => ({
    id: q.id, text: q.text, kind: q.priority === "must" ? "must" : "nice",
    weight: q.weight, evidenceHint: REQUIREMENTS.find((r) => r.id === q.id)?.evidenceHint ?? "",
  }));
}

/** Required qualities need some evidence. Must haves need solid evidence. Only full sample profiles can be opened. */
export function startupShortlist(qualities: Quality[]): string[] {
  return runSample(scoringRequirements(qualities), {
    aliases: CANDIDATES.map((c) => c.alias),
    requiredIds: qualities.filter((q) => q.priority === "required").map((q) => q.id),
  }).shortlist;
}
