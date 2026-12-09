import { describe, expect, it } from "vitest";
import { sharedGraph } from "@/core/shared-profile";
import { ProfileGraph } from "@/core/types";

const student = {
  id: "stu_x",
  name: "Ada Park",
  email: "ada.park@yale.edu",
  classYear: 2027,
  major: "Computer Science",
  isSample: false,
  published: true,
  autoApplyUpdates: true,
  preferences: { blockedCompanies: ["Fernway"], note: "No crypto." },
  anonymizedHeadline: "Junior, CS.",
  anonymizedBullets: [],
  createdAt: "2026-12-09T00:00:00.000Z",
};
const source = (id: string, extra: Record<string, unknown> = {}) => ({ id, studentId: "stu_x", kind: "github_repo", label: id, locator: `ada/${id}`, readAllowed: true, status: "read", error: null, contentHash: null, lastReadAt: null, ...extra });
const artifact = (id: string, sourceId: string, url: string | null = null) => ({ id, sourceId, studentId: "stu_x", kind: "repo", title: id, url, trust: "verified", meta: {} });
const evidence = (id: string, artifactId: string, extra: Record<string, unknown> = {}) => ({ id, studentId: "stu_x", artifactId, claim: `claim ${id}`, quote: `quote ${id}`, locator: "README.md", kind: "built", trust: "verified", ...extra });
const node = (id: string, type: string, visible = true) => ({ id, studentId: "stu_x", type, label: id, summary: "", visible });
const edge = (id: string, from: string, to: string, evidenceIds: string[]) => ({ id, studentId: "stu_x", from, to, type: "demonstrates", strength: 1, evidenceIds });

const graph = ProfileGraph.parse({
  student,
  sources: [
    source("open"),
    source("secret", { access: "private", repoId: "42" }),
    source("resume", { kind: "pdf", locator: "https://files.example/resume.pdf" }),
    source("note", { kind: "text", locator: "I ran the tutoring desk for two years." }),
  ],
  artifacts: [artifact("a_open", "open"), artifact("a_secret", "secret"), artifact("a_resume", "resume", "https://files.example/resume.pdf"), artifact("a_note", "note")],
  evidence: [
    evidence("e_open", "a_open"),
    evidence("e_secret", "a_secret", { private: true }),
    evidence("e_pending", "a_open", { review: "pending" }),
    evidence("e_hidden_work", "a_open"),
    evidence("e_resume", "a_resume"),
    evidence("e_loose", "a_open"),
  ],
  nodes: [node("shown_work", "project"), node("hidden_work", "project", false), node("private_work", "project"), node("swift", "skill"), node("go", "skill"), node("rust", "skill")],
  edges: [
    edge("1", "shown_work", "swift", ["e_open", "e_pending", "e_resume"]),
    edge("2", "hidden_work", "go", ["e_hidden_work"]),
    edge("3", "private_work", "rust", ["e_secret"]),
  ],
  privateReview: { secret: { pending: 1, approved: 1, hidden: 0 } },
});

describe("what the team can read of someone else's real profile", () => {
  const out = sharedGraph(graph);
  const all = JSON.stringify(out);

  it("keeps the work the student left visible, with the quotes behind it", () => {
    expect(out.student.name).toBe("Ada Park");
    expect(out.nodes.map((n) => n.id)).toEqual(["shown_work", "private_work", "swift"]);
    expect(out.edges.map((e) => e.id)).toEqual(["1"]);
    expect(out.edges[0].evidenceIds).toEqual(["e_open", "e_resume"]);
    expect(out.evidence.map((e) => e.id)).toEqual(["e_open", "e_resume"]);
  });

  it("leaves out the email, the preferences and the student's to-dos", () => {
    expect(out.student.email).toBe("");
    expect(out.student.preferences.blockedCompanies).toEqual([]);
    expect(out.student.preferences.note).toBe("");
    expect(out.privateReview).toBeUndefined();
    expect(all).not.toContain("ada.park@yale.edu");
    expect(all).not.toContain("Fernway");
  });

  it("leaves out everything from a private repo, hidden work and findings not yet approved", () => {
    expect(out.sources.map((s) => s.id)).toEqual(["open", "resume", "note"]);
    expect(out.artifacts.map((a) => a.id)).toEqual(["a_open", "a_resume", "a_note"]);
    for (const gone of ["secret", "e_pending", "e_hidden_work", "hidden_work", "e_loose"]) expect(all).not.toContain(`"${gone}"`);
    expect(all).not.toContain("quote e_secret");
  });

  it("never carries a note's text or where an upload is kept", () => {
    expect(all).not.toContain("tutoring desk");
    expect(all).not.toContain("files.example");
  });
});
