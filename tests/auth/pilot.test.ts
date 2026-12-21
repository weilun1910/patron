import { describe, expect, it } from "vitest";
import { appOrigin, newToken, pilotRole, roleAllowed, tokenHash, validToken, yaleEmail, companyEmail } from "../../src/core/pilot-auth";
import { SAMPLE_EMAILS, sampleLoginRole, sampleRole, SAMPLE_TABS } from "../../src/core/patron-sample";

describe("pilot sign-in policy", () => {
  const env = { PATRON_OCS_EMAILS: "office@yale.edu, other@yale.edu" };

  it("accepts only the exact Yale domain and known roles", () => {
    expect(yaleEmail(" Student@Yale.edu ")).toBe("student@yale.edu");
    for (const email of ["student@gmail.com", "student@yale.edu.evil.com", "student@sub.yale.edu", "not an email"]) expect(yaleEmail(email)).toBeNull();
    expect(pilotRole("ocs")).toBe("ocs");
    expect(pilotRole("admin")).toBeNull();
  });

  it("accepts company domains and rejects personal or malformed addresses", () => {
    expect(companyEmail(" Founder@Acme.co ")).toBe("founder@acme.co");
    expect(roleAllowed("startups", "founder@acme.co", env)).toBe(true);
    for (const email of ["founder@gmail.com", "founder@mail.yahoo.com", "founder@yale.edu", "founder@sub.yale.edu", "a..b@acme.com", "a@-acme.com", "a@acme.com@evil.com", "a b@acme.com"]) {
      expect(companyEmail(email)).toBeNull();
      expect(roleAllowed("startups", email, env)).toBe(false);
    }
  });

  it("requires Yale for students and an approved Yale address for OCS", () => {
    expect(roleAllowed("students", "student@yale.edu", env)).toBe(true);
    expect(roleAllowed("students", "student@acme.com", env)).toBe(false);
    expect(roleAllowed("ocs", "student@yale.edu", env)).toBe(false);
    expect(roleAllowed("ocs", "office@yale.edu", env)).toBe(true);
    expect(roleAllowed("ocs", "office@acme.com", { PATRON_OCS_EMAILS: "office@acme.com" })).toBe(false);
    expect(roleAllowed("ocs", "office@yale.edu", {})).toBe(false);
  });

  it("uses random tokens and a configured safe origin", () => {
    const token = newToken();
    expect(validToken(token)).toBe(true);
    expect(tokenHash(token)).not.toBe(token);
    expect(newToken()).not.toBe(token);
    expect(appOrigin({ NODE_ENV: "production" })).toBeNull();
    expect(appOrigin({ PATRON_APP_URL: "https://patron.example" })).toBe("https://patron.example");
    expect(appOrigin({ PATRON_APP_URL: "https://patron.example/path" })).toBeNull();
    const vercel = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "patron-eta.vercel.app" };
    expect(appOrigin(vercel)).toBe("https://patron-eta.vercel.app");
    expect(appOrigin({ ...vercel, PATRON_APP_URL: "https://patron.example" })).toBe("https://patron.example");
    expect(appOrigin({ ...vercel, VERCEL_ENV: "preview" })).toBeNull();
    expect(appOrigin({ ...vercel, VERCEL_PROJECT_PRODUCTION_URL: "evil.example/path" })).toBeNull();
  });

  it("opens sample usernames on the login form without changing authentication policy", () => {
    expect(sampleLoginRole(" John.Doe ")).toBe("startups");
    expect(sampleLoginRole("john.doe@patron.com")).toBe("startups");
    expect(sampleLoginRole("jane.doe")).toBe("students");
    expect(sampleLoginRole("jack.doe")).toBe("ocs");
    expect(sampleLoginRole("john.doe@other.com")).toBeNull();
    expect(sampleRole("john.doe")).toBeNull();
    expect(roleAllowed("startups", "john.doe", env)).toBe(false);
  });
  it("reserves each fictional sample for its own public view", () => {
    expect(sampleRole(" Jane.Doe@Yale.edu ")).toBe("students");
    const sampleEnv = { PATRON_OCS_EMAILS: SAMPLE_EMAILS.ocs };
    for (const role of ["students", "startups", "ocs"] as const) {
      expect(sampleRole(SAMPLE_EMAILS[role])).toBe(role);
      for (const target of ["students", "startups", "ocs"] as const) {
        expect(roleAllowed(target, SAMPLE_EMAILS[role], sampleEnv)).toBe(false);
      }
      expect(SAMPLE_TABS[role].length).toBeGreaterThan(0);
    }
  });
});
