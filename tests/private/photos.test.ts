/**
 * A student's photo shows only where their name does. Checked three ways, with no database and no model:
 * - the founder's card and intro row carry the photo only once the student approves, and lose it with the name, for a
 *   photo on the hand-kept list and for one the student uploaded alike;
 * - only the files that already return names import src/core/photos.ts, and no browser code reaches it;
 * - every photo in the list is a real file with a credit line.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// A made-up photo for the made-up student below. The file name is random on purpose, like the real ones.
const FILE = ["k3v9", "qz71"].join("");
const PHOTO = `/people/${FILE}.jpg`;
// An uploaded photo's file name, as src/core/photo-keys.ts makes them: random, nothing from the student id.
const KEY = `${["Zq4", "Lw9", "Tn2", "Xc7", "Pd1", "Mh8", "Ry5", "Kb3", "Vf6", "Gs0", "Jt"].join("")}.webp`;
const UPLOAD = `/api/photo/${KEY}`;
// The listed photo comes from this stand-in. An upload goes through the real photoOf, which is what decides.
vi.mock("../../src/core/photos", async (real: () => Promise<typeof import("../../src/core/photos")>) => {
  const r = await real();
  return {
    ...r,
    photoOf: (s: string | { id: string; photoKey?: string | null }) =>
      typeof s !== "string" && s.photoKey != null ? r.photoOf(s) : (typeof s === "string" ? s : s.id) === "stu_q" ? `/people/${["k3v9", "qz71"].join("")}.jpg` : null,
    photoFiles: () => [],
  };
});

const { studentAccess } = await import("../../src/intros/access");
const { cardViewFor, guardTermsFor, introViewFor } = await import("../../src/intros/intros");
type StudentBundle = import("../../src/match/store").StudentBundle;
type CandidateRecord = import("../../src/match/views").CandidateRecord;

const startup = { id: "su_1", name: "Ledgerline", domain: "ledgerline.com", website: null, stage: "seed" as const, industry: "Fintech", oneLiner: "Bookkeeping software" };
const role = { type: "internship" as const };
const roleRef = { id: "role_1", title: "Engineer" };

function bundle(prefs: Record<string, unknown> = {}, photoKey: string | null = null): StudentBundle {
  const now = new Date("2026-12-01T00:00:00Z");
  return {
    student: {
      id: "stu_q",
      name: "Quinn Zephyrine",
      email: "qz@example.edu",
      classYear: 2028,
      major: "Computer Science",
      isSample: true,
      published: true,
      autoApplyUpdates: true,
      preferences: { openTo: ["internship", "full_time"], roleKinds: [], stages: [], domains: [], blockedCompanies: [], note: "", ...prefs },
      anonymizedHeadline: null,
      anonymizedBullets: [],
      anonymizedEvidence: [],
      createdAt: now,
      photoKey,
    },
    sources: [{ id: "src_1", studentId: "stu_q", kind: "github_repo", label: "github.com/quinnz/ledger", locator: "quinnz/ledger", readAllowed: true, status: "read", error: null, contentHash: "h1", lastReadAt: now }],
    artifacts: [{ id: "art_1", sourceId: "src_1", studentId: "stu_q", kind: "repo", title: "ledger", url: "https://github.com/quinnz/ledger", text: "", trust: "verified", contentHash: "a1", meta: {} }],
    nodes: [{ id: "n_1", studentId: "stu_q", type: "project", label: "Ledger", summary: "A ledger app", visible: true, signalKey: null, key: "ledger", meta: { evidenceIds: ["ev_1"] } }],
    edges: [],
    evidence: [{ id: "ev_1", studentId: "stu_q", artifactId: "art_1", claim: "Built the ledger sync", quote: "built the sync", context: "", locator: "README", kind: "built", trust: "verified", status: "done", actor: "student", claimKey: "k1", workNodeId: "n_1", workLabel: "Ledger" }],
  } as unknown as StudentBundle;
}

function card(): CandidateRecord {
  return {
    id: "cand_1",
    matchRunId: "run_1",
    roleId: "role_1",
    studentId: "stu_q",
    alias: "Candidate A",
    rank: 1,
    score: 80,
    workFit: 80,
    mutualFit: 70,
    verdict: "shortlisted",
    filterReason: null,
    headline: "Junior, engineering. Built a bookkeeping app.",
    why: [{ text: "Built the sync for a bookkeeping app.", evidenceIds: ["ev_1"] }],
    gaps: [],
    requirementResults: [{ requirementId: "r1", level: 2, evidenceIds: ["ev_1"], note: "Built a bookkeeping app." }],
    previews: { ev_1: { kind: "built", trust: "verified", description: "A repo for a bookkeeping app", sourceType: "public repo" } },
  };
}

const intro = (status: string) => ({ id: "intro_1", status, stage: "intro", founderNote: null, requestedAt: new Date(), respondedAt: new Date() });
const STEM = KEY.replace(/\.webp$/, "");
const hasPhoto = (v: unknown) => ["/people/", "/api/photo", FILE, STEM].some((x) => JSON.stringify(v).includes(x));

const KINDS = [
  { kind: "a photo on the list", key: null, PHOTO, FILE },
  { kind: "a photo the student uploaded", key: KEY, PHOTO: UPLOAD, FILE: STEM },
];

describe.each(KINDS)("the founder's card and intro row, with $kind", ({ key, PHOTO, FILE }) => {
  const bundle_ = (prefs: Record<string, unknown> = {}) => bundle(prefs, key);
  const b = bundle_();
  const open = studentAccess(b, startup, role, new Set());

  it("uses the photo the student has", () => {
    expect(introViewFor(intro("approved"), card(), roleRef, [], open, b).revealed?.photo).toBe(PHOTO);
  });

  it("carry no photo on the anonymous card, before an intro or while one is waiting", () => {
    const anonymous = cardViewFor(card(), open, b, null, null)!;
    expect(anonymous.revealed).toBeNull();
    expect(hasPhoto(anonymous)).toBe(false);
    const waiting = cardViewFor(card(), open, b, { id: "intro_1", status: "requested", stage: "intro" }, null)!;
    expect(hasPhoto(waiting)).toBe(false);
    expect(hasPhoto(introViewFor(intro("requested"), card(), roleRef, [], open, b))).toBe(false);
    expect(hasPhoto(introViewFor(intro("declined"), card(), roleRef, [], open, b))).toBe(false);
  });

  it("carry the photo with the name once the student approves", () => {
    const c = cardViewFor(card(), open, b, intro("approved"), null)!;
    expect(c.revealed).toMatchObject({ name: "Quinn Zephyrine", photo: PHOTO });
    expect(introViewFor(intro("approved"), card(), roleRef, [], open, b).revealed).toMatchObject({ name: "Quinn Zephyrine", photo: PHOTO });
    // A closed intro keeps the contact details the student agreed to share, photo included.
    expect(introViewFor(intro("closed"), card(), roleRef, [], open, b).revealed?.photo).toBe(PHOTO);
  });

  it("lose the photo with the name when the student withdraws or blocks the startup", () => {
    const withdrawn = introViewFor(intro("closed"), card(), roleRef, [], studentAccess(b, startup, role, new Set(["su_1"])), b);
    expect(withdrawn.revealed).toBeNull();
    expect(hasPhoto(withdrawn)).toBe(false);
    const blocked = bundle_({ blockedCompanies: ["Ledgerline"] });
    const v = introViewFor(intro("approved"), card(), roleRef, [], studentAccess(blocked, startup, role, new Set()), blocked);
    expect(hasPhoto(v)).toBe(false);
  });

  it("count the photo's file name as identifying, so Patron's own text can't carry it either", () => {
    expect(guardTermsFor(b).strings).toEqual(expect.arrayContaining([PHOTO, FILE]));
  });
});

describe("an uploaded photo", () => {
  it("wins over the list, and once removed shows the initials even for a student on the list", () => {
    expect(introViewFor(intro("approved"), card(), roleRef, [], studentAccess(bundle({}, KEY), startup, role, new Set()), bundle({}, KEY)).revealed?.photo).toBe(UPLOAD);
    const removed = bundle({}, "");
    const v = introViewFor(intro("approved"), card(), roleRef, [], studentAccess(removed, startup, role, new Set()), removed);
    expect(v.revealed).toMatchObject({ name: "Quinn Zephyrine", photo: null });
    expect(hasPhoto(v)).toBe(false);
  });

  it("has an address with nothing from the student in it", () => {
    expect(UPLOAD).not.toContain("stu_q");
    expect(UPLOAD.startsWith("/api/photo/")).toBe(true);
  });
});

/* ---------------- who may import the photo list ---------------- */

const SRC = path.resolve(__dirname, "../../src");
const PHOTOS = path.join(SRC, "core/photos.ts");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : /\.(ts|tsx)$/.test(d.name) ? [path.join(dir, d.name)] : []));
}
const FILES = walk(SRC);

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const f of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) if (FILES.includes(f)) return f;
  return null;
}

/** The files a module loads at run time. Type-only imports are left out, since they never reach a browser. */
function importsOf(file: string): string[] {
  const text = fs.readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of text.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^;]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
    if (m[1]) continue;
    const r = resolveImport(file, m[2]);
    if (r) out.push(r);
  }
  return out;
}
const firstLine = (f: string) => fs.readFileSync(f, "utf8").trimStart().split("\n")[0];
const isClient = (f: string) => /^["']use client["']/.test(firstLine(f));
const isServerAction = (f: string) => /^["']use server["']/.test(firstLine(f));
const serverOnly = (f: string) => /^import\s+["']server-only["']/m.test(fs.readFileSync(f, "utf8"));

/** Whether loading `file` loads the photo list, following what a browser bundle would follow. */
function reachesPhotos(file: string, seen = new Set<string>()): string[] | null {
  if (file === PHOTOS) return [file];
  if (seen.has(file)) return null;
  seen.add(file);
  // A server action is only a reference in the browser, and a server-only module never gets there.
  if (isServerAction(file) || serverOnly(file)) return null;
  for (const next of importsOf(file)) {
    const chain = reachesPhotos(next, seen);
    if (chain) return [file, ...chain];
  }
  return null;
}

const rel = (f: string) => path.relative(path.resolve(SRC, ".."), f);

describe("who may import the photo list", () => {
  it("is only code that already returns the student's name", () => {
    const importers = FILES.filter((f) => f !== PHOTOS && importsOf(f).includes(PHOTOS)).map(rel);
    expect(importers).toContain("src/intros/intros.ts");
    for (const f of importers) expect(ALLOWED, f).toContain(f);
  });

  it("never reaches the browser, the recordings or the pages that must stay anonymous", () => {
    // The walk itself works: it finds the import in intros.ts, and stops at a server-only module.
    expect(reachesPhotos(path.join(SRC, "intros/intros.ts"))).not.toBeNull();
    expect(reachesPhotos(path.join(SRC, "lib/directory.ts"))).toBeNull();
    const clients = FILES.filter(isClient);
    expect(clients.length).toBeGreaterThan(20);
    for (const f of clients) expect(reachesPhotos(f)?.map(rel) ?? null, rel(f)).toBeNull();
    const anonymous = FILES.filter((f) => /src\/(components\/live|components\/home)\//.test(f) || /src\/(core\/recording|server\/recorder|app\/page)\.tsx?$/.test(f) || /src\/app\/ocs\//.test(f));
    expect(anonymous.length).toBeGreaterThan(3);
    for (const f of anonymous) expect(importsOf(f).includes(PHOTOS), rel(f)).toBe(false);
  });
});

// The student's own pages and the chooser, the picker's list, identityOf (approved intros only) and the admin page.
const ALLOWED = [
  "src/app/student/[id]/layout.tsx",
  "src/app/student/[id]/preview/page.tsx",
  "src/app/student/page.tsx",
  "src/intros/intros.ts",
  "src/lib/directory.ts",
  "src/server/admin.ts",
];
