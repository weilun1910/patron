/**
 * The admin page's reads and writes (src/app/admin). Only the admin page calls these, and every action checks the
 * admin's access first (src/server/admin-access.ts).
 *
 * Remove is reversible. It sets removed_at on the student or startup, and the existing reads leave that row out:
 * the persona pickers and lists (listStudents, listStartups), matching (loadBundles), the career office numbers
 * (getOcsStats), searches (createRun) and the student's own intros and view log (src/intros/intros.ts). A removed
 * student's bundle is missing, so a founder's shortlist treats them the way it treats a student who left: the card
 * is retired as "Student no longer on Patron" the next time the shortlist is read. Put back clears removed_at and
 * returns those cards to the shortlist.
 */
import "server-only";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { adminActions, candidates, evidence, graphNodes, intros, matchRuns, profileRuns, roles, sources, startups, students } from "@/db/schema";
import { id as newId } from "@/core/ids";
import { logoOf } from "@/core/logos";
import { photoOf } from "@/core/photos";
import type { LogoRef } from "@/core/types";
import { publicMessage } from "@/lib/action-result";
import { blobConfigured, deletePhoto, deleteUpload, uploadPathname } from "@/ingest/upload-store";
import { isPhotoKey } from "@/core/photo-keys";
import { FIXTURES_DIR, UPLOADS_DIR } from "@/ingest/paths";
import { canGrantOpen, grantOpen } from "./admin-access";
import { forgetInstallation, getConnection } from "@/profile/private-repos";
import { countRowsOf, deleteRowsOf, type SubjectKind, type Tx } from "./rows-of";

export type { SubjectKind };
export type AdminAction = "remove" | "put_back" | "delete" | "open_workspace";

/** What a removal writes on a card, from src/intros/access.ts. Put back looks for exactly this. */
const GONE = "Student no longer on Patron";

const WORK_TYPES = ["project", "experience", "writing", "course"];

export interface AdminStudentRow {
  kind: "student";
  id: string;
  name: string;
  email: string;
  isSample: boolean;
  published: boolean;
  createdAt: string;
  removedAt: string | null;
  sources: number;
  evidence: number;
  /** Their photo (src/core/photos.ts). The admin page shows names. */
  photo: string | null;
}

export interface AdminStartupRow {
  kind: "startup";
  id: string;
  name: string;
  domain: string;
  isSample: boolean;
  verified: boolean;
  createdAt: string;
  removedAt: string | null;
  roles: number;
  searches: number;
  intros: number;
  /** For a visitor's copy of a sample startup (src/core/sample-copies.ts), the sample it was made from. */
  sampleOf: string | null;
  /** For a sample, how many visitors' copies of it are on Patron. */
  copies: number;
  /** The sample's logo, for a sample or a visitor's copy of one (src/core/logos.ts). */
  logo: LogoRef | null;
}

export interface AdminActionRow {
  id: string;
  at: string;
  action: AdminAction;
  subjectKind: SubjectKind;
  subjectId: string;
  subjectName: string;
  isSample: boolean;
  detail: Record<string, unknown>;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

async function countBy<T extends string>(rows: Promise<Array<{ key: T | null; n: number }>>): Promise<Map<string, number>> {
  return new Map((await rows).filter((r) => r.key).map((r) => [r.key as string, Number(r.n)]));
}

/* ---------------- lists ---------------- */

/** Students newest first: those still on Patron, those removed, or one by id whichever it is. */
export async function adminStudents(which: "live" | "removed" | { id: string } = "live"): Promise<AdminStudentRow[]> {
  await ready();
  const rows = await db
    .select()
    .from(students)
    .where(which === "removed" ? isNotNull(students.removedAt) : which === "live" ? isNull(students.removedAt) : eq(students.id, which.id))
    .orderBy(desc(students.createdAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [src, ev] = await Promise.all([
    countBy(db.select({ key: sources.studentId, n: count() }).from(sources).where(inArray(sources.studentId, ids)).groupBy(sources.studentId)),
    countBy(db.select({ key: evidence.studentId, n: count() }).from(evidence).where(inArray(evidence.studentId, ids)).groupBy(evidence.studentId)),
  ]);
  return rows.map((s) => ({
    kind: "student",
    id: s.id,
    name: s.name,
    email: s.email,
    isSample: s.isSample,
    published: s.published,
    createdAt: s.createdAt.toISOString(),
    removedAt: iso(s.removedAt),
    sources: src.get(s.id) ?? 0,
    evidence: ev.get(s.id) ?? 0,
    photo: photoOf(s),
  }));
}

/**
 * Startups newest first: those still on Patron, those removed, one by id whichever it is, or the copies visitors made
 * of one sample. The live list leaves visitors' copies out: each sample shows once, with how many copies it has.
 */
export async function adminStartups(which: "live" | "removed" | { id: string } | { copiesOf: string } = "live"): Promise<AdminStartupRow[]> {
  await ready();
  const rows = await db
    .select()
    .from(startups)
    .where(
      which === "removed"
        ? isNotNull(startups.removedAt)
        : which === "live"
          ? and(isNull(startups.removedAt), isNull(startups.sampleOf))
          : "id" in which
            ? eq(startups.id, which.id)
            : and(eq(startups.sampleOf, which.copiesOf), isNull(startups.removedAt)),
    )
    .orderBy(desc(startups.createdAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [ro, runs, ins, copies] = await Promise.all([
    countBy(db.select({ key: roles.startupId, n: count() }).from(roles).where(inArray(roles.startupId, ids)).groupBy(roles.startupId)),
    countBy(db.select({ key: roles.startupId, n: count() }).from(matchRuns).innerJoin(roles, eq(roles.id, matchRuns.roleId)).where(inArray(roles.startupId, ids)).groupBy(roles.startupId)),
    countBy(db.select({ key: intros.startupId, n: count() }).from(intros).where(inArray(intros.startupId, ids)).groupBy(intros.startupId)),
    countBy(db.select({ key: startups.sampleOf, n: count() }).from(startups).where(and(inArray(startups.sampleOf, ids), isNull(startups.removedAt))).groupBy(startups.sampleOf)),
  ]);
  return rows.map((s) => ({
    kind: "startup",
    id: s.id,
    name: s.name,
    domain: s.domain,
    isSample: s.isSample,
    verified: s.verified,
    createdAt: s.createdAt.toISOString(),
    removedAt: iso(s.removedAt),
    roles: ro.get(s.id) ?? 0,
    searches: runs.get(s.id) ?? 0,
    intros: ins.get(s.id) ?? 0,
    sampleOf: s.sampleOf,
    copies: copies.get(s.id) ?? 0,
    logo: logoOf(s),
  }));
}

/* ---------------- details ---------------- */

export interface AdminStudentDetail extends AdminStudentRow {
  classYear: number;
  major: string;
  wants: string[];
  works: number;
  sourceList: Array<{ id: string; kind: string; label: string; status: string; addedAt: string; private: boolean; upload: boolean }>;
  /** error is only the short sentence the student saw, never the raw error. */
  builds: Array<{ id: string; kind: string; status: string; startedAt: string; finishedAt: string | null; works: number | null; evidence: number | null; error: string | null }>;
  cards: Array<{ id: string; roleTitle: string; startupName: string; verdict: string; at: string }>;
  intros: Array<{ id: string; roleTitle: string; startupName: string; status: string; at: string }>;
  actions: AdminActionRow[];
}

export interface AdminStartupDetail extends AdminStartupRow {
  website: string | null;
  oneLiner: string;
  stage: string;
  industry: string;
  headcount: number | null;
  roleList: Array<{ id: string; title: string; type: string; status: string; createdAt: string; searches: number; lastSearchAt: string | null; lastShortlisted: number | null }>;
  introList: Array<{ id: string; roleTitle: string; studentName: string; studentId: string; studentPhoto: string | null; status: string; at: string }>;
  /** For a sample, the copies visitors made of it, newest first. */
  copyList: AdminStartupRow[];
  actions: AdminActionRow[];
}

/** A private source is named only as "a private repo" (the private-repos change adds sources.access). */
export function isPrivateSource(s: object): boolean {
  return (s as { access?: unknown }).access === "private";
}

/** What a student said they want: the kinds of role in their words, or the role types they are open to. */
export function wantsOf(prefs: { roleKinds?: string[]; openTo?: string[] } | null | undefined): string[] {
  if (prefs?.roleKinds?.length) return prefs.roleKinds;
  return (prefs?.openTo ?? []).map((t) => (t === "internship" ? "internships" : "full-time roles"));
}

/** A startup's name as the admin page shows it, saying when it's a visitor's copy of a sample. */
export function startupLabel(s: { startupName: string; sampleOf: string | null }, start = false): string {
  if (!s.sampleOf) return s.startupName;
  return `${start ? "A" : "a"} visitor's copy of ${s.startupName}`;
}

export async function adminStudent(studentId: string): Promise<AdminStudentDetail | null> {
  const [row] = await adminStudents({ id: studentId });
  if (!row) return null;
  const [stu] = await db.select().from(students).where(eq(students.id, studentId));
  const [src, works, builds, cands, ins, acts] = await Promise.all([
    db.select().from(sources).where(eq(sources.studentId, studentId)).orderBy(desc(sources.createdAt)),
    db.select({ n: count() }).from(graphNodes).where(and(eq(graphNodes.studentId, studentId), inArray(graphNodes.type, WORK_TYPES), eq(graphNodes.visible, true))),
    db.select().from(profileRuns).where(eq(profileRuns.studentId, studentId)).orderBy(desc(profileRuns.startedAt)).limit(8),
    db
      .select({ c: candidates, run: { startedAt: matchRuns.startedAt, status: matchRuns.status }, roleTitle: roles.title, roleId: roles.id, startupName: startups.name, sampleOf: startups.sampleOf })
      .from(candidates)
      .innerJoin(matchRuns, eq(matchRuns.id, candidates.matchRunId))
      .innerJoin(roles, eq(roles.id, candidates.roleId))
      .innerJoin(startups, eq(startups.id, roles.startupId))
      .where(and(eq(candidates.studentId, studentId), inArray(candidates.verdict, ["shortlisted", "withdrawn"]))),
    db
      .select({ i: intros, roleTitle: roles.title, startupName: startups.name, sampleOf: startups.sampleOf })
      .from(intros)
      .innerJoin(roles, eq(roles.id, intros.roleId))
      .innerJoin(startups, eq(startups.id, intros.startupId))
      .where(eq(intros.studentId, studentId))
      .orderBy(desc(intros.requestedAt)),
    adminActionsFor(studentId),
  ]);
  // One card per role: the one from that role's latest search.
  const latest = new Map<string, (typeof cands)[number]>();
  for (const c of cands) {
    const had = latest.get(c.roleId);
    if (!had || had.run.startedAt < c.run.startedAt) latest.set(c.roleId, c);
  }
  return {
    ...row,
    classYear: stu.classYear,
    major: stu.major,
    wants: wantsOf(stu.preferences),
    works: Number(works[0]?.n ?? 0),
    sourceList: src.map((s) => ({
      id: s.id,
      kind: s.kind,
      label: isPrivateSource(s) ? "A private repo" : s.label,
      status: s.status,
      addedAt: s.createdAt.toISOString(),
      private: isPrivateSource(s),
      upload: s.kind === "pdf" && s.locator.startsWith("data/uploads/"),
    })),
    builds: builds.map((r) => {
      const stats = (r.stats ?? {}) as Record<string, unknown>;
      const num = (k: string) => (typeof stats[k] === "number" ? (stats[k] as number) : null);
      return { id: r.id, kind: r.kind, status: r.status, startedAt: r.startedAt.toISOString(), finishedAt: iso(r.finishedAt), works: num("nodes"), evidence: num("evidence"), error: r.status === "failed" ? publicMessage(r.error) : null };
    }),
    cards: [...latest.values()]
      .sort((a, b) => +b.run.startedAt - +a.run.startedAt)
      .map((c) => ({ id: c.c.id, roleTitle: c.roleTitle, startupName: startupLabel(c), verdict: c.c.verdict, at: (c.c.withdrawnAt ?? c.run.startedAt).toISOString() })),
    intros: ins.map((r) => ({ id: r.i.id, roleTitle: r.roleTitle, startupName: startupLabel(r), status: r.i.status, at: r.i.requestedAt.toISOString() })),
    actions: acts,
  };
}

export async function adminStartup(startupId: string): Promise<AdminStartupDetail | null> {
  const [row] = await adminStartups({ id: startupId });
  if (!row) return null;
  const [su] = await db.select().from(startups).where(eq(startups.id, startupId));
  const roleRows = await db.select().from(roles).where(eq(roles.startupId, startupId)).orderBy(desc(roles.createdAt));
  const roleIds = roleRows.map((r) => r.id);
  const [runs, ins, acts, copyList] = await Promise.all([
    roleIds.length ? db.select().from(matchRuns).where(inArray(matchRuns.roleId, roleIds)).orderBy(desc(matchRuns.startedAt)) : Promise.resolve([]),
    db
      .select({ i: intros, roleTitle: roles.title, studentName: students.name, studentPhotoKey: students.photoKey })
      .from(intros)
      .innerJoin(roles, eq(roles.id, intros.roleId))
      .innerJoin(students, eq(students.id, intros.studentId))
      .where(eq(intros.startupId, startupId))
      .orderBy(desc(intros.requestedAt)),
    adminActionsFor(startupId),
    su.isSample ? adminStartups({ copiesOf: startupId }) : Promise.resolve([]),
  ]);
  return {
    ...row,
    website: su.website,
    oneLiner: su.oneLiner,
    stage: su.stage,
    industry: su.industry,
    headcount: su.headcount,
    roleList: roleRows.map((r) => {
      const mine = runs.filter((x) => x.roleId === r.id);
      const done = mine.find((x) => x.status === "done");
      return { id: r.id, title: r.title, type: r.type, status: r.status, createdAt: r.createdAt.toISOString(), searches: mine.length, lastSearchAt: iso(mine[0]?.startedAt), lastShortlisted: done ? done.shortlisted : null };
    }),
    introList: ins.map((r) => ({ id: r.i.id, roleTitle: r.roleTitle, studentName: r.studentName, studentId: r.i.studentId, studentPhoto: photoOf({ id: r.i.studentId, photoKey: r.studentPhotoKey }), status: r.i.status, at: r.i.requestedAt.toISOString() })),
    copyList,
    actions: acts,
  };
}

/* ---------------- the admin's own log ---------------- */

function toActionRow(r: typeof adminActions.$inferSelect): AdminActionRow {
  return { id: r.id, at: r.at.toISOString(), action: r.action as AdminAction, subjectKind: r.subjectKind as SubjectKind, subjectId: r.subjectId, subjectName: r.subjectName, isSample: r.isSample, detail: r.detail ?? {} };
}

export async function adminActionsFor(subjectId: string): Promise<AdminActionRow[]> {
  await ready();
  const rows = await db.select().from(adminActions).where(eq(adminActions.subjectId, subjectId)).orderBy(desc(adminActions.at));
  return rows.map(toActionRow);
}


/** `copyOf`: for a visitor's copy of a sample startup, the sample, kept in the detail so the feed can say so after a delete. */
async function logAction(tx: Tx | typeof db, a: { action: AdminAction; kind: SubjectKind; id: string; name: string; isSample: boolean; copyOf?: string | null; detail?: Record<string, unknown> }): Promise<string> {
  const logId = newId("adm");
  const detail = { ...(a.detail ?? {}), ...(a.copyOf ? { copyOf: a.copyOf } : {}) };
  await tx.insert(adminActions).values({ id: logId, action: a.action, subjectKind: a.kind, subjectId: a.id, subjectName: a.name, isSample: a.isSample, detail });
  return logId;
}

export function subjectKindOf(id: string): SubjectKind {
  return id.startsWith("su_") ? "startup" : "student";
}

async function subject(kind: SubjectKind, id: string): Promise<{ name: string; isSample: boolean; removedAt: Date | null; sampleOf: string | null }> {
  await ready();
  const [row] =
    kind === "student"
      ? await db.select({ name: students.name, isSample: students.isSample, removedAt: students.removedAt }).from(students).where(eq(students.id, id))
      : await db.select({ name: startups.name, isSample: startups.isSample, removedAt: startups.removedAt, sampleOf: startups.sampleOf }).from(startups).where(eq(startups.id, id));
  if (!row) throw new Error(kind === "student" ? "Patron couldn't find that profile. It may already be gone." : "Patron couldn't find that startup. It may already be gone.");
  return { sampleOf: null, ...row };
}

/* ---------------- remove and put back ---------------- */

/** Takes a student or startup off Patron until it is put back. Doing it twice changes nothing. */
export async function removeSubject(kind: SubjectKind, id: string): Promise<void> {
  const s = await subject(kind, id);
  if (s.removedAt) return;
  await db.transaction(async (tx) => {
    const table = kind === "student" ? students : startups;
    const done = await tx.update(table).set({ removedAt: new Date() }).where(and(eq(table.id, id), isNull(table.removedAt))).returning({ id: table.id });
    if (done.length) await logAction(tx, { action: "remove", kind, id, name: s.name, isSample: s.isSample, copyOf: s.sampleOf });
  });
}

/**
 * Brings a removed student or startup back. For a student, the shortlist cards their removal retired go back on the
 * shortlist: only cards retired as "Student no longer on Patron" since the removal, which is the only thing that
 * writes that reason while the student still exists.
 */
export async function putBackSubject(kind: SubjectKind, id: string): Promise<{ cardsBack: number }> {
  const s = await subject(kind, id);
  if (!s.removedAt) return { cardsBack: 0 };
  const removedAt = s.removedAt;
  return db.transaction(async (tx) => {
    let cardsBack = 0;
    if (kind === "student") {
      const back = await tx
        .update(candidates)
        .set({ verdict: "shortlisted", filterReason: null, withdrawnAt: null })
        .where(and(eq(candidates.studentId, id), eq(candidates.verdict, "withdrawn"), eq(candidates.filterReason, GONE), gte(candidates.withdrawnAt, removedAt)))
        .returning({ id: candidates.id });
      cardsBack = back.length;
    }
    const table = kind === "student" ? students : startups;
    const done = await tx.update(table).set({ removedAt: null }).where(and(eq(table.id, id), isNotNull(table.removedAt))).returning({ id: table.id });
    if (done.length) await logAction(tx, { action: "put_back", kind, id, name: s.name, isSample: s.isSample, copyOf: s.sampleOf, detail: kind === "student" ? { cardsBack } : {} });
    return { cardsBack };
  });
}

/* ---------------- delete for good ---------------- */

// Which rows belong to a student or startup is worked out by column in src/server/rows-of.ts, shared with Start over
// on a visitor's copy of a sample startup.

/** The uploaded PDFs of a student: their own folder, or the older flat folder for sources made before it. */
async function uploadsOf(studentId: string): Promise<string[]> {
  const rows = await db.select({ locator: sources.locator }).from(sources).where(and(eq(sources.studentId, studentId), eq(sources.kind, "pdf")));
  return rows.map((r) => r.locator.trim()).filter((l) => !!uploadPathname(l));
}

export interface DeletePreview {
  kind: SubjectKind;
  id: string;
  name: string;
  isSample: boolean;
  removed: boolean;
  /** Rows per table that Delete for good would remove. */
  rows: Record<string, number>;
  files: number;
  /** A sample that comes from the seed files, so the next seed makes it again. */
  fromSeed: boolean;
}

export async function deletePreview(kind: SubjectKind, id: string): Promise<DeletePreview> {
  const s = await subject(kind, id);
  const rows = await countRowsOf(db, kind, id);
  return { kind, id, name: s.name, isSample: s.isSample, removed: !!s.removedAt, rows, files: kind === "student" ? (await uploadsOf(id)).length : 0, fromSeed: await fromSeed(kind, id) };
}

async function fromSeed(kind: SubjectKind, id: string): Promise<boolean> {
  if (kind === "startup") return !!(await db.select({ key: startups.fixtureKey }).from(startups).where(eq(startups.id, id)))[0]?.key;
  return id.startsWith("stu_") && existsSync(path.resolve(process.cwd(), FIXTURES_DIR, id.slice(4), "student.json"));
}

/** Deletes one uploaded PDF: from Blob when it is connected, otherwise from data/uploads on this machine. */
async function deleteFile(locator: string): Promise<void> {
  if (blobConfigured()) return deleteUpload(locator);
  const root = path.resolve(process.cwd(), UPLOADS_DIR);
  const abs = path.resolve(process.cwd(), locator);
  if (!abs.startsWith(root + path.sep)) return;
  await fs.rm(abs, { force: true });
  // The student's own folder goes too once it is empty.
  const dir = path.dirname(abs);
  if (dir !== root) await fs.rmdir(dir).catch(() => {});
}

export interface DeleteReport {
  rows: Record<string, number>;
  files: number;
  filesFailed: number;
}

/**
 * Deletes a removed student or startup and everything that hangs off it, then their uploaded files. Only a removed
 * row can be deleted, and only when the name typed matches. It can't be undone.
 */
export async function deleteForGood(kind: SubjectKind, id: string, typedName: string): Promise<DeleteReport> {
  const s = await subject(kind, id);
  if (!s.removedAt) throw new Error("Remove it first. Only a removed profile or startup can be deleted for good.");
  const typed = String(typedName ?? "").trim().replace(/\s+/g, " ");
  if (typed !== s.name.trim().replace(/\s+/g, " ")) throw new Error("Type the name exactly as it's shown to delete it.");
  const files = kind === "student" ? await uploadsOf(id) : [];
  const github = kind === "student" ? await getConnection(id) : null;
  const photo = kind === "student" ? (await db.select({ key: students.photoKey }).from(students).where(eq(students.id, id)))[0]?.key : null;

  const { rows, logId, detail } = await db.transaction(async (tx) => {
    const out = await deleteRowsOf(tx, kind, id);
    const detail = { rows: Object.values(out).reduce((a, b) => a + b, 0), files: files.length + (isPhotoKey(photo) ? 1 : 0) };
    return { rows: out, detail, logId: await logAction(tx, { action: "delete", kind, id, name: s.name, isSample: s.isSample, copyOf: s.sampleOf, detail }) };
  });

  // Files go after the rows are gone, so a failure here leaves no profile pointing at a missing file.
  let filesFailed = 0;
  for (const f of files) {
    try {
      await deleteFile(f);
    } catch (e) {
      filesFailed++;
      console.error(`[admin] could not delete an uploaded file of ${id}:`, e instanceof Error ? e.message : e);
    }
  }
  // The photo they uploaded, if any (src/core/photo-keys.ts). Counted with the files if it can't be deleted.
  if (isPhotoKey(photo)) {
    try {
      await deletePhoto(photo, process.cwd());
    } catch (e) {
      filesFailed++;
      console.error(`[admin] could not delete the photo of ${id}:`, e instanceof Error ? e.message : e);
    }
  }
  if (filesFailed) await db.update(adminActions).set({ detail: { ...detail, filesFailed } }).where(eq(adminActions.id, logId));
  // The connection row went with the student. Take Patron off their GitHub account too, so nothing is left there.
  if (github) await forgetInstallation(github.installationId);
  return { rows, files: detail.files - filesFailed, filesFailed };
}

/* ---------------- open a workspace ---------------- */

/**
 * Where the admin page sends Felix to see a profile or startup as its owner does. Online with the owner check on, it
 * puts a grant for that one workspace in his browser and logs the open. Anywhere else the page is already open to
 * him (or is a sample, which nobody edits), so it only says where to go.
 */
export async function openWorkspace(kind: SubjectKind, id: string): Promise<{ path: string; granted: boolean }> {
  const s = await subject(kind, id);
  if (s.removedAt) throw new Error("Put it back first. A removed profile or startup has no pages.");
  const path = kind === "student" ? `/student/${id}` : `/startup/${id}`;
  if (s.isSample || !canGrantOpen()) return { path, granted: false };
  await grantOpen(id);
  await logAction(db, { action: "open_workspace", kind, id, name: s.name, isSample: s.isSample, copyOf: s.sampleOf });
  return { path, granted: true };
}
