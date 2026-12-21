import { describe, expect, it } from "vitest";
import { hashPassword, validPassword, verifyPassword } from "@/core/passwords";
import { companyEmail, emailForRole, isStartupTestEmail, yaleEmail } from "@/core/pilot-auth";

describe("passwords", () => {
  it("hashes with a unique salt and verifies only the correct password", async () => {
    const password = "a long test password";
    const a = await hashPassword(password);
    const b = await hashPassword(password);
    expect(a).not.toBe(b);
    expect(a).not.toContain(password);
    expect(await verifyPassword(password, a)).toBe(true);
    expect(await verifyPassword("a different password", a)).toBe(false);
    expect(await verifyPassword(password, "invalid")).toBe(false);
  });
  it("rejects passwords outside the allowed length", () => {
    expect(validPassword("short")).toBe(false);
    expect(validPassword("x".repeat(129))).toBe(false);
  });
});

describe("startup test mailbox", () => {
  it("allows only the specified Gmail address for startups", () => {
    expect(companyEmail(" Opusignotum@gmail.com ")).toBe("opusignotum@gmail.com");
    expect(isStartupTestEmail("OPUSIGNOTUM@gmail.com")).toBe(true);
    expect(companyEmail("another@gmail.com")).toBeNull();
    expect(companyEmail("opusignotum@googlemail.com")).toBeNull();
    expect(companyEmail("founder@company.com")).toBe("founder@company.com");
    expect(emailForRole("students", "opusignotum@gmail.com")).toBeNull();
    expect(yaleEmail("student@yale.edu")).toBe("student@yale.edu");
    expect(yaleEmail("student@notyale.edu")).toBeNull();
  });
});
