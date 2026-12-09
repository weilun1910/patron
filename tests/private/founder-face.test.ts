/** founderFace, privateLeaks and the last guard on founder views. Canary words are built at runtime. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertNoPrivate, founderArtifact, founderFace, privateIdentity, privateLeaks } from "../../src/core/private-evidence";

const canary = (n: string) => `Qz${n}vex`;
const REPO = canary("orbit"); // a distinctive repo name
const OWNER = "sam-" + canary("own").toLowerCase();
const QUOTE = `The ${canary("relay")} worker retries each failed webhook three times before it pages anyone on call`;

const id = privateIdentity({ owner: OWNER, repo: REPO, paths: [`src/${canary("relay")}/dispatcher.ts`, "src/index.ts"], quotes: [QUOTE] });

afterEach(() => vi.restoreAllMocks());

describe("founderFace", () => {
  it("empties quote, context and locator for a private row and keeps the claim", () => {
    const row = { id: "e1", claim: "Wrote retry logic for a webhook worker", quote: QUOTE, context: `...${QUOTE}...`, locator: "src/x.ts", private: true };
    const f = founderFace(row);
    expect(f).toEqual({ ...row, quote: "", context: "", locator: "" });
  });
  it("returns a public row untouched, as the same object", () => {
    const row = { id: "e2", claim: "Built a parser", quote: "I built the parser", context: "x", locator: "README" };
    expect(founderFace(row)).toBe(row);
  });
  it("gives a private artifact no title, link, owner, repo or files", () => {
    const a = { title: REPO, url: `https://github.com/${OWNER}/${REPO}`, meta: { owner: OWNER, repo: REPO, filesRead: ["a.ts"], languages: { Go: 90 }, studentCommits: 140, private: true }, sourceLabel: `${OWNER}/${REPO}` };
    const f = founderArtifact(a);
    expect(f.url).toBeNull();
    expect(JSON.stringify(f)).not.toContain(REPO);
    expect(JSON.stringify(f)).not.toContain(OWNER);
    expect(f.meta).toEqual({ languages: { Go: 90 }, studentCommits: 140, private: true });
  });
  it("leaves a public artifact alone", () => {
    const a = { title: "parser", url: "https://github.com/a/parser", meta: { stars: 3 } };
    expect(founderArtifact(a)).toBe(a);
  });
});

describe("privateLeaks", () => {
  it("catches a six-word run from the quote", () => {
    expect(privateLeaks("They made sure each failed webhook three times before it was dropped", id)).toEqual([{ kind: "quote" }]);
  });
  it("ignores a run that's also in an approved claim", () => {
    const claim = "Retries each failed webhook three times before paging";
    expect(privateLeaks(`They wrote code that ${claim.toLowerCase()}.`, id, [claim])).toEqual([]);
  });
  it("catches the repo name, the owner, a path segment and a file name", () => {
    expect(privateLeaks(`Worked on ${REPO} all term`, id)).toEqual([{ kind: "name" }]);
    expect(privateLeaks(`Code by ${OWNER}`, id)).toEqual([{ kind: "name" }]);
    expect(privateLeaks(`The ${canary("relay")} module`, id)).toEqual([{ kind: "name" }]);
    expect(privateLeaks("See dispatcher for details", id)).toEqual([{ kind: "name" }]);
  });
  it("doesn't flag a generic repo name or ordinary path words", () => {
    const g = privateIdentity({ owner: null, repo: "backend", paths: ["src/server/index.ts", "lib/utils.py"] });
    expect(privateLeaks("Built a backend server with clean utils and an index of routes", g)).toEqual([]);
  });
  it("catches a private term", () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", canary("term"));
    expect(privateLeaks(`Something about ${canary("term")}`, privateIdentity({}))).toEqual([{ kind: "term" }]);
    vi.unstubAllEnvs();
  });
});

describe("assertNoPrivate", () => {
  it("clears leaking evidence details, replaces leaking lines and never throws", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const view = {
      headline: `Built ${REPO}, a webhook system`,
      why: [{ text: "Writes retry logic for webhook workers", evidence: [{ quote: QUOTE, url: `https://github.com/${OWNER}/${REPO}`, title: REPO, claim: "Writes retry logic" }] }],
      at: new Date(0),
    };
    const { view: out, fixed } = assertNoPrivate(view, id);
    const json = JSON.stringify(out);
    expect(json).not.toContain(REPO);
    expect(json).not.toContain(OWNER);
    expect(json).not.toContain("failed webhook three times before");
    expect(out.why[0].evidence[0].url).toBeNull();
    expect(out.why[0].evidence[0].quote).toBe("");
    expect(out.why[0].text).toBe("Writes retry logic for webhook workers");
    expect(out.at).toBeInstanceOf(Date);
    expect(fixed).toEqual(["headline", "why[0].evidence[0].quote", "why[0].evidence[0].url", "why[0].evidence[0].title"]);
    // The log names fields, never the text.
    expect(String(warn.mock.calls[0][0])).not.toContain(REPO);
  });
  it("returns the same object when nothing leaks", () => {
    const view = { headline: "Writes integration tests for a payments backend" };
    expect(assertNoPrivate(view, id).view).toBe(view);
  });
});
