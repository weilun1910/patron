/**
 * The rules for a student's own details and photo, with no database: what a valid change is, how the anonymous
 * headline's opening follows the class year and major, what a photo file must be, who may get an uploaded photo, and
 * what a founder and the career office see of a student who deleted their profile.
 */
import { describe, expect, it } from "vitest";
import { cleanDetails, detailsProblems, mayServePhoto, swapHeadlinePrefix } from "../../src/core/student-details";
import { PHOTO_ACCEPT, isPhotoKey, newPhotoKey, photoPathname, photoTypeOfKey, photoUrl, sniffPhoto } from "../../src/core/photo-keys";
import { photoOf } from "../../src/core/photos";
import { headlinePrefix } from "../../src/profile/lint";
import { computeOcsStats, withoutRemoved } from "../../src/server/ocs";
import { LEFT_LINE, LEFT_REASON } from "../../src/intros/lines";
import type { StudentAccess } from "../../src/core/owner-keys";

const good = { name: "Ada Quill", email: "ada@yale.edu", classYear: 2027, major: "Computer Science" };

describe("details", () => {
  it("are kept trimmed, with the email in lower case", () => {
    expect(cleanDetails({ name: "  Ada   Quill ", email: " ADA@Yale.EDU ", classYear: "2028", major: " Economics " })).toEqual({ name: "Ada Quill", email: "ada@yale.edu", classYear: 2028, major: "Economics" });
  });

  it("need a name, a real-looking email, a major and one of the two class years", () => {
    expect(detailsProblems(good)).toEqual({});
    const p = detailsProblems({ name: "", email: "ada@", classYear: 2031, major: "" });
    expect(p).toEqual({
      name: "Add your name. Startups only see it after you approve an intro.",
      email: "That doesn't look like an email address.",
      classYear: "Pick 2027 or 2028.",
      major: "Add your major, or what you're planning to major in.",
    });
    expect(detailsProblems({ ...good, name: "x".repeat(81) }).name).toBe("Use a shorter name.");
  });

  it("let a student keep a class year they already have", () => {
    expect(detailsProblems({ ...good, classYear: 2026 }).classYear).toBeDefined();
    expect(detailsProblems({ ...good, classYear: 2026 }, 2026)).toEqual({});
  });

  it("use only plain words a person reads", () => {
    const all = Object.values(detailsProblems({ name: "", email: "", classYear: 0, major: "" })).join(" ");
    expect(all).not.toMatch(/[–—·!]/);
  });
});

describe("the headline's opening", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  it("follows a new class year and major, and keeps the model's sentence", () => {
    const old = `${headlinePrefix(2027, "Computer Science", now)} Built a payments ledger used by two clubs.`;
    expect(old.startsWith("Senior, engineering.")).toBe(true);
    expect(swapHeadlinePrefix(old, headlinePrefix(2028, "Economics", now))).toBe("Junior, economics. Built a payments ledger used by two clubs.");
    expect(swapHeadlinePrefix("Senior, math and data. Ran the stats for a lab.", "Junior, economics.")).toBe("Junior, economics. Ran the stats for a lab.");
  });

  it("leaves a headline that doesn't open that way alone", () => {
    expect(swapHeadlinePrefix("Built a payments ledger.", "Senior, economics.")).toBe("Built a payments ledger.");
    expect(swapHeadlinePrefix(null, "Senior, economics.")).toBeNull();
    expect(swapHeadlinePrefix("Junior, engineering.", "Senior, economics.")).toBe("Senior, economics.");
  });
});

describe("photo files", () => {
  it("get a random name with nothing from the student in it", () => {
    const a = newPhotoKey("jpg");
    const b = newPhotoKey("jpg");
    expect(a).not.toBe(b);
    expect(isPhotoKey(a)).toBe(true);
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}\.jpg$/);
    expect(photoUrl(a)).toBe(`/api/photo/${a}`);
    expect(photoPathname(a)).toBe(`data/photos/${a}`);
    expect(photoTypeOfKey(newPhotoKey("webp"))).toBe("image/webp");
  });

  it("refuse anything that could leave the photos folder", () => {
    for (const bad of ["../x.jpg", "stu_abc.jpg", `${"a".repeat(32)}.svg`, `${"a".repeat(32)}.jpg/..`, "", null]) expect(isPhotoKey(bad)).toBe(false);
    expect(() => photoPathname("../../.env.local")).toThrow();
  });

  it("are JPEG, PNG or WebP by their own bytes, whatever they claim to be", () => {
    expect(sniffPhoto(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("jpg");
    expect(sniffPhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("png");
    expect(sniffPhoto(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe("webp");
    expect(sniffPhoto(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(sniffPhoto(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(sniffPhoto(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffPhoto(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]))).toBeNull();
    expect(PHOTO_ACCEPT).toBe("image/jpeg,image/png,image/webp");
  });
});

describe("photoOf", () => {
  const key = newPhotoKey("png");
  it("shows an upload over the list, the initials once removed, and the list otherwise", () => {
    expect(photoOf({ id: "stu_nobody", photoKey: key })).toBe(`/api/photo/${key}`);
    expect(photoOf({ id: "stu_felix", photoKey: key })).toBe(`/api/photo/${key}`);
    expect(photoOf({ id: "stu_felix", photoKey: "" })).toBeNull();
    expect(photoOf({ id: "stu_felix", photoKey: null })).toBe(photoOf("stu_felix"));
    expect(photoOf({ id: "stu_nobody" })).toBeNull();
    // A value in the column that isn't a photo file name never becomes a path.
    expect(photoOf({ id: "stu_nobody", photoKey: "../../secret.jpg" })).toBeNull();
  });
});

describe("who may get an uploaded photo", () => {
  const ask = (o: Partial<{ exists: boolean; removed: boolean; admin: boolean; checkOn: boolean; access: StudentAccess; intro: boolean }>) =>
    mayServePhoto({
      exists: o.exists ?? true,
      removed: o.removed ?? false,
      admin: o.admin ?? false,
      checkOn: o.checkOn ?? true,
      access: async () => o.access ?? "none",
      approvedIntro: async () => o.intro ?? false,
    });

  it("lets in whoever may see the name", async () => {
    expect(await ask({ access: "edit" })).toBe(true);
    expect(await ask({ access: "view" })).toBe(true);
    expect(await ask({ access: "shown" })).toBe(true);
    expect(await ask({ admin: true })).toBe(true);
    expect(await ask({ admin: true, removed: true })).toBe(true);
    expect(await ask({ checkOn: false, access: "none" })).toBe(true);
    expect(await ask({ access: "preview", intro: true })).toBe(true);
  });

  it("turns everyone else away", async () => {
    expect(await ask({ exists: false, admin: true })).toBe(false);
    expect(await ask({ removed: true, access: "edit" })).toBe(false);
    expect(await ask({ removed: true, checkOn: false })).toBe(false);
    expect(await ask({ access: "preview" })).toBe(false);
    expect(await ask({ access: "none" })).toBe(false);
  });
});

describe("a student who deleted their profile", () => {
  it("is left out of the career office numbers, like a removed one", () => {
    const at = new Date("2026-12-01T00:00:00Z");
    const rows = {
      st: [{ id: "stu_live", published: true, removedAt: null }],
      src: [],
      ev: [],
      su: [{ id: "su_1", name: "Ledgerline", verified: true, removedAt: null }],
      ro: [{ id: "role_1", startupId: "su_1", type: "internship", status: "matched" }],
      runs: [{ id: "run_1", roleId: "role_1", status: "done", startedAt: at, finishedAt: at, shortlisted: 2 }],
      cands: [
        { matchRunId: "run_1", roleId: "role_1", studentId: "stu_live", verdict: "shortlisted" },
        { matchRunId: "run_1", roleId: "role_1", studentId: "stu_gone", verdict: "withdrawn" },
      ],
      ins: [
        { id: "i_1", roleId: "role_1", startupId: "su_1", studentId: "stu_live", status: "approved", stage: "intro", requestedAt: at, respondedAt: at },
        { id: "i_2", roleId: "role_1", startupId: "su_1", studentId: "stu_gone", status: "closed", stage: "intro", requestedAt: at, respondedAt: at },
      ],
      chk: [],
      outs: [],
    } as unknown as Parameters<typeof withoutRemoved>[0];
    const kept = withoutRemoved(rows);
    expect(kept.intros.map((i) => i.id)).toEqual(["i_1"]);
    expect(kept.shortlistedCandidates).toHaveLength(1);
    expect(() => computeOcsStats(kept)).not.toThrow();
  });

  it("leaves founders a plain line in place of the name", () => {
    expect(LEFT_LINE).toBe("They left Patron.");
    expect(LEFT_REASON).toBe("student left Patron");
  });
});
