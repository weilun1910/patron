import { describe, expect, it } from "vitest";
import { isFailed, publicMessage } from "@/lib/action-result";

describe("publicMessage", () => {
  it("keeps a message written for a person", () => {
    expect(publicMessage(new Error("Patron's model is busy right now. Give it a minute and try again."))).toBe("Patron's model is busy right now. Give it a minute and try again.");
    expect(publicMessage(new Error("A role needs at least one must have. Edit the list instead."))).toBe("A role needs at least one must have. Edit the list instead.");
  });

  it("replaces anything that looks like it came from the runtime or the database", () => {
    const generic = "Something went wrong. Try again.";
    expect(publicMessage(new Error("connect ECONNREFUSED 127.0.0.1:5433"))).toBe(generic);
    expect(publicMessage(new Error('duplicate key value violates unique constraint "students_email_key"'))).toBe(generic);
    expect(publicMessage(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(generic);
    expect(publicMessage(new Error("line one\n    at run (/app/src/match/run.ts:95:11)"))).toBe(generic);
    expect(publicMessage(new Error(""))).toBe(generic);
    expect(publicMessage(new Error("x".repeat(400)))).toBe(generic);
    expect(publicMessage(undefined)).toBe(generic);
  });
});

describe("isFailed", () => {
  it("only matches the failure shape", () => {
    expect(isFailed({ failed: "No" })).toBe(true);
    expect(isFailed({ failed: "No", id: "x" })).toBe(false);
    expect(isFailed({ ok: false, reason: "No" })).toBe(false);
    expect(isFailed(undefined)).toBe(false);
    expect(isFailed(null)).toBe(false);
    expect(isFailed("failed")).toBe(false);
  });
});
