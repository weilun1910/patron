/** What the conversation guide shows. Safe to import from the browser; the writing lives in ./guide.ts. */
export type GuideKind = "ownership" | "judgment" | "transfer";

export const GUIDE_KINDS: GuideKind[] = ["ownership", "judgment", "transfer"];

export const GUIDE_LABEL: Record<GuideKind, string> = {
  ownership: "Was it theirs?",
  judgment: "How they decide",
  transfer: "Would it carry over?",
};

export interface GuideQuestion {
  kind: GuideKind;
  question: string;
  /** What a strong answer would show, in a line. */
  listenFor: string;
}
