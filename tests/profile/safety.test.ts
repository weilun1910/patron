import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isOwnUploadLocator, readResolved, resolveSourcePath } from "../../src/ingest/paths";
import { FixtureSourceError, SkipSourceError, type ReadContext } from "../../src/ingest/types";
import { allSourcesFailedMessage, plainError, PlainError } from "../../src/profile/errors";
import { BUSY_MESSAGE, ModelBusyError } from "../../src/ai/gemini";

let root = "";
const ctx = (over: Partial<ReadContext> = {}): ReadContext => ({ studentId: "stu_a", githubHandles: [], rootDir: root, ...over });

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "patron-paths-"));
  fs.mkdirSync(path.join(root, "data/uploads/stu_a"), { recursive: true });
  fs.mkdirSync(path.join(root, "data/uploads/stu_b"), { recursive: true });
  fs.mkdirSync(path.join(root, "fixtures/students/felix"), { recursive: true });
  fs.writeFileSync(path.join(root, "data/uploads/stu_a/resume.pdf"), "a");
  fs.writeFileSync(path.join(root, "data/uploads/stu_b/resume.pdf"), "b");
  fs.writeFileSync(path.join(root, "data/uploads/legacy.pdf"), "legacy");
  fs.writeFileSync(path.join(root, "fixtures/students/felix/resume.pdf"), "fixture");
  fs.writeFileSync(path.join(root, "secret.txt"), "secret");
  fs.symlinkSync(path.join(root, "secret.txt"), path.join(root, "data/uploads/stu_a/link.pdf"));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("resolveSourcePath (no seed flag)", () => {
  it("opens the student's own upload and the legacy flat upload", async () => {
    expect((await readResolved(resolveSourcePath("data/uploads/stu_a/resume.pdf", ctx(), "pdf"), "nf")).toString()).toBe("a");
    expect((await readResolved(resolveSourcePath("data/uploads/legacy.pdf", ctx(), "pdf"), "nf")).toString()).toBe("legacy");
  });
  it("refuses another student's upload, absolute paths, '..' and other folders", () => {
    for (const loc of ["data/uploads/stu_b/resume.pdf", path.join(root, "secret.txt"), "/etc/passwd", "data/uploads/stu_a/../stu_b/resume.pdf", "../secret.txt", "secret.txt", "data/uploads/stu_a\\..\\x.pdf", "data/uploads/stu_a/sub/x.pdf", ""]) {
      expect(() => resolveSourcePath(loc, ctx(), "pdf"), loc).toThrow(SkipSourceError);
      expect(() => resolveSourcePath(loc, ctx(), "pdf"), loc).not.toThrow(FixtureSourceError);
    }
  });
  it("treats fixture files as seed-only (kept, not read)", () => {
    expect(() => resolveSourcePath("fixtures/students/felix/resume.pdf", ctx(), "pdf")).toThrow(FixtureSourceError);
    expect(() => resolveSourcePath("fixtures/students/felix/artifacts/a.md", ctx(), "sample_pack")).toThrow(FixtureSourceError);
    expect(() => resolveSourcePath("/etc/passwd", ctx(), "sample_pack")).toThrow(FixtureSourceError);
  });
  it("refuses a symlink that leaves the upload folder", async () => {
    await expect(readResolved(resolveSourcePath("data/uploads/stu_a/link.pdf", ctx(), "pdf"), "nf")).rejects.toThrow(SkipSourceError);
  });
  it("reports a missing upload as a plain skip", async () => {
    await expect(readResolved(resolveSourcePath("data/uploads/stu_a/missing.pdf", ctx(), "pdf"), "PDF not found")).rejects.toThrow("PDF not found");
  });
});

describe("resolveSourcePath (seed flag)", () => {
  it("reads fixtures, still refuses anything outside fixtures and uploads", async () => {
    expect((await readResolved(resolveSourcePath("fixtures/students/felix/resume.pdf", ctx({ allowFixtures: true }), "pdf"), "nf")).toString()).toBe("fixture");
    expect(() => resolveSourcePath("fixtures/students/../../secret.txt", ctx({ allowFixtures: true }), "pdf")).toThrow(SkipSourceError);
    expect(() => resolveSourcePath("/etc/passwd", ctx({ allowFixtures: true }), "sample_pack")).toThrow(SkipSourceError);
  });
});

describe("isOwnUploadLocator", () => {
  it("accepts only data/uploads/<studentId>/<file>", () => {
    expect(isOwnUploadLocator("data/uploads/stu_a/resume.pdf", "stu_a")).toBe(true);
    expect(isOwnUploadLocator("data/uploads/stu_b/resume.pdf", "stu_a")).toBe(false);
    expect(isOwnUploadLocator("data/uploads/stu_a/../x.pdf", "stu_a")).toBe(false);
    expect(isOwnUploadLocator("fixtures/students/felix/resume.pdf", "stu_a")).toBe(false);
    expect(isOwnUploadLocator("/data/uploads/stu_a/x.pdf", "stu_a")).toBe(false);
  });
});

describe("plainError", () => {
  it("never passes a provider's raw text through", () => {
    const raw = new Error('got status: 429 Too Many Requests. {"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}');
    expect(plainError(raw)).toBe(BUSY_MESSAGE);
    expect(plainError(new ModelBusyError())).toBe(BUSY_MESSAGE);
    expect(plainError(new Error("every model in the chain is out of quota for today"))).toBe(BUSY_MESSAGE);
    expect(plainError(new Error('ApiError: {"error":{"code":400,"message":"Request contains an invalid argument."}}'))).toBe("Something went wrong. Try again in a minute.");
    expect(plainError(new Error("GitHub 403 on /repos/x/y: {\"message\":\"API rate limit exceeded\"}"))).not.toMatch(/\{|API rate/);
  });
  it("keeps messages written for the student", () => {
    expect(plainError(new SkipSourceError("Private repositories are never read."))).toBe("Private repositories are never read.");
    expect(plainError(new PlainError("Patron couldn't read any of your sources."))).toBe("Patron couldn't read any of your sources.");
  });
  it("says busy when any failure was a quota case", () => {
    expect(allSourcesFailedMessage([new Error("HTTP 404 for x"), new Error("429 quota")])).toBe(BUSY_MESSAGE);
    expect(allSourcesFailedMessage([new Error("HTTP 404 for x")])).toMatch(/couldn't read any/);
  });
});
