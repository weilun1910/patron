/** The student's own description of work that can't be linked. Self-reported, capped at 600 characters. */
import type { FetchedArtifact } from "./types";

export const TEXT_CAP = 600;

export function readText(locator: string, label: string): FetchedArtifact[] {
  const text = locator.trim().slice(0, TEXT_CAP);
  if (!text) return [];
  return [
    {
      kind: "note",
      title: label || "Self-described work",
      url: null,
      text,
      trust: "self_reported",
      meta: { selfDescribed: true, truncated: locator.trim().length > TEXT_CAP },
    },
  ];
}
