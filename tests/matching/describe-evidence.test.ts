import { describe, expect, it } from "vitest";
import { describeEvidence, tidyAbout, type PreviewArtifact } from "../../src/match/preview";

const base: PreviewArtifact = { kind: "writing", title: "t", url: "https://example.substack.com/p/x", trust: "verified", meta: {}, words: 900 };
const repo: PreviewArtifact = { kind: "repo", title: "r", url: "https://github.com/x/y", trust: "verified", meta: { languages: { Python: 9000, HTML: 200 }, studentCommits: 235, commitShare: 0.97 }, words: 400 };

describe("evidence descriptions don't repeat what kind of thing it is", () => {
  it("drops a container the model named in its phrase", () => {
    expect(tidyAbout("an essay on a live demo failure", base)).toBe("a live demo failure");
    expect(tidyAbout("a blog post about stablecoin rules.", base)).toBe("stablecoin rules");
    expect(tidyAbout("A case study of a checkout redesign", { ...base, kind: "page" })).toBe("a checkout redesign");
    expect(describeEvidence("wrote", "verified", base, "an essay on a live demo failure")).not.toMatch(/essay on an essay/i);
  });

  it("leaves a phrase alone when the word is part of the subject", () => {
    expect(tidyAbout("a document data extraction tool", { ...base, kind: "document" })).toBe("a document data extraction tool");
    expect(tidyAbout("paper trading strategies", base)).toBe("paper trading strategies");
    expect(tidyAbout("post-training evaluation", base)).toBe("post-training evaluation");
  });

  it("cleans up repo phrases", () => {
    expect(tidyAbout("a Python PDF extraction repository", repo)).toBe("PDF extraction");
    expect(tidyAbout("a repository for LLM-driven cost optimization", repo)).toBe("LLM-driven cost optimization");
    expect(tidyAbout("a Python repo for schedule syncing", repo)).toBe("schedule syncing");
    expect(describeEvidence("built", "verified", repo, "a Python PDF extraction repository")).toMatch(/^A Python repo for PDF extraction, where the candidate wrote 200\+ commits/);
    // only repos get the repo rules
    expect(tidyAbout("a repository of case law", base)).toBe("a repository of case law");
  });

  it("handles the phrases the seeded searches actually produced", () => {
    const doc: PreviewArtifact = { ...base, kind: "document", url: null, trust: "document" };
    expect(tidyAbout("a GitHub repository for document processing", repo)).toBe("document processing");
    expect(tidyAbout("an open-source document processing repository", repo)).toBe("open-source document processing");
    expect(tidyAbout("a document on project scoping activities", doc)).toBe("project scoping activities");
    expect(tidyAbout("a report on discovery interview findings", doc)).toBe("discovery interview findings");
    expect(tidyAbout("a newsletter on automated document tools", base)).toBe("automated document tools");
    expect(tidyAbout("an essay on technical demo failures", base)).toBe("technical demo failures");
    expect(tidyAbout("a process mapping and recommendation document", doc)).toBe("a process mapping and recommendation document");
  });

  it("restores the casing of common names", () => {
    expect(tidyAbout("a python pdf extraction utility", base)).toBe("a Python PDF extraction utility");
    expect(tidyAbout("a github coding assistant", base)).toBe("a GitHub coding assistant");
    expect(tidyAbout("customer service AI platform", base)).toBe("customer service AI platform");
    expect(tidyAbout("fairness in hiring", base)).toBe("fairness in hiring");
  });

  it("keeps a phrase whose meaning would change", () => {
    // the readers, not the topic
    expect(tidyAbout("a newsletter for first-generation students", base)).toBe("a newsletter for first-generation students");
    // a repo that holds a report is still about the report
    expect(tidyAbout("a report on bridge failures", repo)).toBe("a report on bridge failures");
    expect(tidyAbout("a repo with no automated tests", repo)).toBe("a repo with no automated tests");
    // "rag" is also an ordinary word
    expect(tidyAbout("rag paper recycling", base)).toBe("rag paper recycling");
  });

  it("never returns an empty phrase", () => {
    expect(tidyAbout("an essay on it", base)).toBe("an essay on it");
  });
});
