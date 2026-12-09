/**
 * Before a student says yes, the home page's founder screens must hold only what Patron's own founder card would:
 * numbers and facts, with no name, handle, site, project or page title, and no quote. This runs Patron's own checks
 * (src/match/lint.ts and ground.ts) over every founder-facing line in the sample, including the wide-screen margin.
 */
import { describe, expect, it } from "vitest";
import { ungroundedNumbers } from "@/match/ground";
import { anonymityIssues, buildIdentityTerms, lintFounderText, numberIssues } from "@/match/lint";
import { ARTIFACTS, CANDIDATES, LINKED, NODES, STUDENT } from "@/components/home/sample";
import { founderMargin } from "@/components/home/sides";

/** Who each candidate is. Only Maya has a name in the sample; the others are known by the titles of their work. */
function identity(alias: string) {
  const c = CANDIDATES.find((x) => x.alias === alias)!;
  const titles = c.why.flatMap((w) => w.evidence.map((e) => e.title)).filter((t) => t !== "In their words");
  if (alias !== "Candidate A") return buildIdentityTerms({ name: "", email: "", handles: [], hosts: [], workLabels: [], artifactTitles: titles, extra: [] });
  return buildIdentityTerms({
    name: STUDENT.name,
    email: "",
    handles: ["maya-f"],
    hosts: LINKED.filter((l) => l.kind === "link").map((l) => l.typed),
    workLabels: NODES.filter((n) => n.type === "project" || n.type === "course" || n.type === "experience").map((n) => n.label),
    artifactTitles: [...titles, ...ARTIFACTS.flatMap((a) => (a.title ? [a.title] : []))],
    extra: ["clinic-scheduler"],
  });
}

/** Everything a founder reads about one candidate before the yes. */
function founderLines(alias: string): string[] {
  const c = CANDIDATES.find((x) => x.alias === alias)!;
  return [c.alias, c.headline, ...c.why.flatMap((w) => [w.text, ...w.evidence.flatMap((e) => [e.sourceType, e.description])]), ...c.levels.map((l) => l.note), ...c.gaps];
}

describe("the founder's shortlist card", () => {
  it("is checked against terms that would catch a name, a site or a project title", () => {
    const maya = identity("Candidate A");
    for (const leak of ["Maya built it", "See maya-ferreira.example", "The clinic-scheduler repo", "A year of clinic-scheduler"]) expect(anonymityIssues(leak, maya), leak).not.toEqual([]);
    expect(anonymityIssues("Built swapbot for volunteers", identity("Candidate C"))).not.toEqual([]);
  });

  for (const c of CANDIDATES) {
    it(`names nothing that identifies ${c.alias}`, () => {
      const terms = identity(c.alias);
      for (const line of founderLines(c.alias)) expect(anonymityIssues(line, terms), line).toEqual([]);
    });

    it(`keeps ${c.alias}'s numbers broad`, () => {
      for (const line of founderLines(c.alias)) expect(numberIssues(line), line).toEqual([]);
    });

    it(`passes the check Patron runs on each of ${c.alias}'s reasons, with every figure in the evidence behind it`, () => {
      const terms = identity(c.alias);
      for (const w of c.why) {
        expect(lintFounderText(w.text, terms), w.text).toEqual([]);
        expect(ungroundedNumbers(w.text, w.evidence.flatMap((e) => [e.quote ?? "", e.description])), w.text).toEqual([]);
      }
    });
  }
});

describe("the margin beside the shortlist at 1600 px and up", () => {
  const margin = founderMargin(CANDIDATES.map((c) => c.alias));

  it("holds no quote and no title from anyone's work", () => {
    for (const c of CANDIDATES)
      for (const e of c.why.flatMap((w) => w.evidence)) {
        if (e.quote) expect(margin).not.toContain(e.quote);
        expect(margin).not.toContain(e.title);
      }
  });

  it("names nothing that identifies anyone on the list", () => {
    for (const c of CANDIDATES) expect(anonymityIssues(margin, identity(c.alias))).toEqual([]);
  });

  it("follows the shortlist, and is empty when nobody is on it", () => {
    expect(founderMargin([])).toBe('""');
    const one = founderMargin(["Candidate C"]);
    expect(one).toContain(CANDIDATES[2].why[0].text);
    expect(one).not.toContain(CANDIDATES[0].why[0].text);
  });
});
