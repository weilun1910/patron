import { describe, expect, it } from "vitest";
import { appOrigin, newToken, pilotRole, roleAllowed, startupInvite, tokenHash, validToken, yaleEmail } from "../../src/core/pilot-auth";

describe("pilot sign-in policy", () => {
  const env = {
    PATRON_STARTUP_INVITES: JSON.stringify({ "founder@yale.edu": "su_example", "new@yale.edu": "new" }),
    PATRON_OCS_EMAILS: "office@yale.edu, other@yale.edu",
  };

  it("accepts only the exact Yale domain and known roles", () => {
    expect(yaleEmail(" Student@Yale.edu ")).toBe("student@yale.edu");
    for (const email of ["student@gmail.com", "student@yale.edu.evil.com", "student@sub.yale.edu", "not an email"]) expect(yaleEmail(email)).toBeNull();
    expect(pilotRole("ocs")).toBe("ocs");
    expect(pilotRole("admin")).toBeNull();
  });

  it("requires separate invitations for startups and OCS", () => {
    expect(roleAllowed("students", "student@yale.edu", env)).toBe(true);
    expect(roleAllowed("startups", "student@yale.edu", env)).toBe(false);
    expect(roleAllowed("startups", "founder@yale.edu", env)).toBe(true);
    expect(roleAllowed("ocs", "founder@yale.edu", env)).toBe(false);
    expect(roleAllowed("ocs", "office@yale.edu", env)).toBe(true);
    expect(startupInvite("new@yale.edu", env)).toBe("new");
    expect(roleAllowed("startups", "founder@gmail.com", env)).toBe(false);
  });

  it("uses random tokens and a configured safe origin", () => {
    const token = newToken();
    expect(validToken(token)).toBe(true);
    expect(tokenHash(token)).not.toBe(token);
    expect(newToken()).not.toBe(token);
    expect(appOrigin({ NODE_ENV: "production" })).toBeNull();
    expect(appOrigin({ PATRON_APP_URL: "https://patron.example" })).toBe("https://patron.example");
    expect(appOrigin({ PATRON_APP_URL: "https://patron.example/path" })).toBeNull();
  });
});
