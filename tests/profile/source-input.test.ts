import { describe, expect, it } from "vitest";
import { normalizeSourceInput, TEXT_CAP, type PublicSourceKind } from "../../src/core/source-input";

const input = (kind: PublicSourceKind, locator: string, label = "") => normalizeSourceInput("stu_one", { kind, label, locator });

describe("the add and edit source fields", () => {
  it("accepts either form of a GitHub link and keeps a custom label", () => {
    expect(input("github_repo", " https://www.github.com/one/tool.git/ ", " My tool ")).toEqual({ kind: "github_repo", locator: "one/tool", label: "My tool" });
    expect(input("github_repo", "one/tool").label).toBe("github.com/one/tool");
    expect(() => input("github_repo", "one")).toThrow("Write it as owner/repo");
  });
  it("adds a protocol and derives a name from the URL when none was supplied", () => {
    expect(input("url", " www.example.org/projects ")).toEqual({ kind: "url", label: "example.org/projects", locator: "https://www.example.org/projects" });
    expect(() => input("url", "two words")).toThrow("That doesn't look like a link.");
    expect(() => input("url", "  ")).toThrow("Add a link, a file or some text first.");
  });
  it("trims notes and applies the same minimum and cap", () => {
    expect(() => input("text", " Short ")).toThrow("Say a little more");
    expect(input("text", "a".repeat(40)).locator).toHaveLength(40);
    expect(input("text", "a".repeat(601)).locator).toHaveLength(TEXT_CAP);
  });
  it("accepts only the student's own uploaded PDF", () => {
    const locator = "data/uploads/stu_one/abc-new.pdf";
    expect(input("pdf", locator, "Draft")).toEqual({ kind: "pdf", locator, label: "Draft" });
    for (const invalid of ["data/uploads/stu_two/a.pdf", "data/uploads/stu_one/../b.pdf", "data/uploads/stu_one/.hidden"]) {
      expect(() => input("pdf", invalid)).toThrow("Upload the PDF again.");
    }
  });
});
