/**
 * Gives the steps a ground of their own and something at their sides. Wrap the steps in it: <Sides><Journey /></Sides>.
 *
 * At every width, a band the full width of the window sits behind each step, and its tone says whose step it is:
 * the page's paper for the student, a lighter band for Patron, a darker one for the founder. So the seven steps
 * are seven places down the page and not one long sheet. On very wide screens (1600 px and up) three steps also
 * carry the words they were made from out into the margin, where they fade to nothing before the edge of the
 * screen: the README beside the step where Patron reads it, the job post beside the step where the founder pastes
 * it, and beside the shortlist, the reasons and evidence the founder reads there.
 *
 * The shortlist is a founder's view before anyone has said yes, so its margin holds only what the founder's card
 * holds: each reason and the description of the evidence behind it. No quote, no project or page title, no name.
 * The journey sets it (founderMargin), because it follows who is on the shortlist.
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

/** What the founder reads on the shortlist for these people, as a CSS string. Empty when nobody is on it. */
export function founderMargin(aliases: string[]): string {
  return quoted(
    aliases
      .flatMap((alias) => CANDIDATES.filter((c) => c.alias === alias))
      .flatMap((c) => c.why.map((reason) => [`> ${reason.text}`, ...reason.evidence.map((e) => `  ${e.sourceType}. ${e.description}`)].join("\n")))
      .join("\n\n"),
  );
}

export function Sides({ children }: { children: ReactNode }) {
  return (
    <div className="hv2-sides" style={{ "--hv2-side-readme": quoted(readme), "--hv2-side-post": quoted(post), "--hv2-side-quotes": founderMargin(CANDIDATES.map((c) => c.alias)) } as CSSProperties}>
      {children}
    </div>
  );
}
