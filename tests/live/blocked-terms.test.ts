/**
 * The blocked-term pass a recording always gets (clearBlockedTerms), and what it leaves to founder views. Pure: no
 * database, no model. The blocked term is made up and only set for the length of each test.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertNoPrivate, clearBlockedTerms } from "../../src/core/private-evidence";

const BLOCKED = "Halcyonbrook";

afterEach(() => vi.unstubAllEnvs());

describe("clearBlockedTerms", () => {
  it("does nothing when no blocked terms are set", () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", "");
    const view = { label: `${BLOCKED} archive` };
    const res = clearBlockedTerms(view);
    expect(res.view).toBe(view);
    expect(res.fixed).toEqual([]);
  });

  it("clears every string that names one, names and arrays included, in any case", () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", BLOCKED);
    const view = { student: { name: "Tamsin Vell", terms: ["tvell", `${BLOCKED.toLowerCase()}-labs`] }, steps: [{ kind: "node", node: { id: "n1", label: `${BLOCKED} archive` } }], url: `https://example.com/${BLOCKED}` };
    const res = clearBlockedTerms(view);
    expect(res.view).toEqual({ student: { name: "Tamsin Vell", terms: ["tvell", ""] }, steps: [{ kind: "node", node: { id: "n1", label: "" } }], url: null });
    expect(res.fixed.sort()).toEqual(["steps[0].node.label", "student.terms[1]", "url"]);
    // The input is left as it was.
    expect(view.steps[0].node.label).toBe(`${BLOCKED} archive`);
  });

  it("leaves fields the caller marks as not text", () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", BLOCKED);
    const view = { id: `src_${BLOCKED}`, title: `${BLOCKED} notes` };
    const res = clearBlockedTerms(view, (_path, key) => key === "id");
    expect(res.view).toEqual({ id: `src_${BLOCKED}`, title: "" });
  });
});

describe("founder views keep their own rule", () => {
  it("assertNoPrivate still returns at once for a student with no private repo", () => {
    // Founder views keep blocked terms out upstream (ingest drops their lines, extract and consolidate drop items that
    // name one), and assertNoPrivate's plain line would call public work private, so it is unchanged here.
    vi.stubEnv("PATRON_PRIVATE_TERMS", BLOCKED);
    const view = { headline: `Built the ${BLOCKED} archive` };
    expect(assertNoPrivate(view, { terms: [], quotes: [] }).view).toBe(view);
  });

  it("assertNoPrivate still clears a blocked term once there is a private identity", () => {
    vi.stubEnv("PATRON_PRIVATE_TERMS", BLOCKED);
    const res = assertNoPrivate({ headline: `Built the ${BLOCKED} archive`, quote: `${BLOCKED} runs nightly` }, { terms: ["zirconwharf"], quotes: [] });
    expect(res.view).toEqual({ headline: "Patron read this work in a private repo.", quote: "" });
  });
});
