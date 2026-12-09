/**
 * Gives the steps a ground of their own and something at their sides. Wrap the steps in it: <Sides><Journey /></Sides>.
 *
 * At every width, a band the full width of the window sits behind each step, and its tone says whose step it is:
 * the page's paper for the student, a lighter band for Patron, a darker one for the founder. So the seven steps
 * are seven places down the page and not one long sheet. On very wide screens (1600 px and up) three steps also
 * carry the words they were made from out into the margin, where they fade to nothing before the edge of the
 * screen: the README beside the step where Patron reads it, the job post beside the step where the founder pastes
 * it, and the quotes behind each reason beside the shortlist.
 *
 * All of it is drawn by home.css (the block marked "Sides") on the step sections' data-who and data-step. The
 * margin words come from sample.ts and are handed to the CSS as custom properties, so they are decoration only:
 * nothing is added to the page for a screen reader or a pointer, and nothing moves.
 */
import type { CSSProperties, ReactNode } from "react";
import { CANDIDATES, POST_INTRO, POST_LINES, README } from "./sample";

/** Text as a CSS string, for a `content` property. */
function quoted(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\A ")}"`;
}

const readme = README.map((block) => block.parts.map((part) => (typeof part === "string" ? part : part.text)).join("")).join("\n\n");
const post = [...POST_INTRO, "", ...POST_LINES.map((line) => `- ${line.text}`)].join("\n");
const quotes = CANDIDATES.flatMap((candidate) => candidate.why.flatMap((reason) => reason.evidence))
  .filter((evidence) => evidence.quote)
  .map((evidence) => `> ${evidence.quote}\n  ${evidence.title}`)
  .join("\n\n");

export function Sides({ children }: { children: ReactNode }) {
  return (
    <div className="hv2-sides" style={{ "--hv2-side-readme": quoted(readme), "--hv2-side-post": quoted(post), "--hv2-side-quotes": quoted(quotes) } as CSSProperties}>
      {children}
    </div>
  );
}
