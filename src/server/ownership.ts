import "server-only";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, ready } from "@/db/client";
import { candidates, evidence, founderFeedback, graphNodes, intros, learningNotes, outcomeReasons, roles, sources, suggestions } from "@/db/schema";
import { pageRole, pilotSession } from "@/server/pilot-auth";
import type { Seer } from "@/intros/sandbox";
import type { StudentAccess, StartupAccess } from "@/core/owner-keys";

// Pilot access always requires a verified session. Legacy browser keys cannot grant access.
export const ownerCheckOn = () => true;
export class NotOwnerError extends Error {
  constructor(message = "Sign in with the account that owns this workspace.") { super(message); this.name = "NotOwnerError"; }
}
export const SAMPLE_STUDENT = "Sample profiles cannot be changed here.";

export async function studentAccess(id: string): Promise<"edit" | "none"> {
  const s = await pilotSession();
  return s?.role === "students" && s.subjectId === id ? "edit" : "none";
}
export async function startupAccess(id: string): Promise<"edit" | "none"> {
  const s = await pilotSession();
  return s?.role === "startups" && s.subjectId === id ? "edit" : "none";
}
export async function requireStudentEdit(id: string) {
  if (await studentAccess(id) !== "edit") throw new NotOwnerError();
}
export const requireStudentRead = requireStudentEdit;
export async function requireStartupEdit(id: string) {
  if (await startupAccess(id) !== "edit") throw new NotOwnerError();
}

async function studentFor(table: "source" | "node" | "suggestion" | "evidence", id: string) {
  await ready();
  const t = { source: sources, node: graphNodes, suggestion: suggestions, evidence }[table];
  const [row] = await db.select({ id: t.studentId }).from(t).where(eq(t.id, id)).limit(1);
  if (!row) throw new NotOwnerError();
  await requireStudentEdit(row.id);
}
export const requireSourceEdit = (id: string) => studentFor("source", id);
export const requireNodeEdit = (id: string) => studentFor("node", id);
export const requireSuggestionEdit = (id: string) => studentFor("suggestion", id);
export const requireEvidenceRead = (id: string) => studentFor("evidence", id);
export const requireEvidenceEdit = requireEvidenceRead;

export async function requireRoleEdit(id: string) {
  await ready();
  const [row] = await db.select({ id: roles.startupId }).from(roles).where(eq(roles.id, id)).limit(1);
  if (!row) throw new NotOwnerError();
  await requireStartupEdit(row.id);
}
export async function requireCandidateEdit(id: string) {
  await ready();
  const [row] = await db.select({ id: candidates.roleId }).from(candidates).where(eq(candidates.id, id)).limit(1);
  if (!row) throw new NotOwnerError();
  await requireRoleEdit(row.id);
}
export async function requireIntroEdit(id: string, side: "student" | "startup") {
  await ready();
  const [row] = await db.select({ student: intros.studentId, startup: intros.startupId }).from(intros).where(eq(intros.id, id)).limit(1);
  if (!row) throw new NotOwnerError();
  if (side === "student") await requireStudentEdit(row.student);
  else await requireStartupEdit(row.startup);
}
export async function requireNoteEdit(id: string) {
  await ready();
  const [row] = await db.select({ id: learningNotes.startupId }).from(learningNotes).where(eq(learningNotes.id, id)).limit(1);
  if (!row) throw new NotOwnerError();
  await requireStartupEdit(row.id);
}
export async function requireReasonEdit(src: { kind: "feedback" | "ended" | "hired"; id: string }) {
  await ready();
  if (src.kind === "feedback") {
    const [row] = await db.select({ id: founderFeedback.roleId }).from(founderFeedback).where(eq(founderFeedback.id, src.id)).limit(1);
    if (!row) throw new NotOwnerError();
    await requireRoleEdit(row.id);
  } else {
    const [row] = await db.select({ id: outcomeReasons.introId }).from(outcomeReasons).where(eq(outcomeReasons.id, src.id)).limit(1);
    if (!row) throw new NotOwnerError();
    await requireIntroEdit(row.id, "startup");
  }
}

export async function canFollowRun(owner: { studentId?: string; roleId?: string }) {
  try {
    if (owner.studentId) await requireStudentRead(owner.studentId);
    else if (owner.roleId) await requireRoleEdit(owner.roleId);
    else return false;
    return true;
  } catch (error) { if (error instanceof NotOwnerError) return false; throw error; }
}

export async function studentPage(id: string, _part: "work" | "own" = "work"): Promise<"edit" | "view" | "shown"> {
  const s = await pageRole("students");
  if (s.subjectId !== id) notFound();
  return "edit";
}
export async function studentPreviewAccess(id: string): Promise<StudentAccess> {
  await studentPage(id);
  return "edit";
}
export async function studentView(id: string): Promise<{ access: StudentAccess; owner: boolean }> {
  await studentPage(id);
  return { access: "edit" as const, owner: true };
}
export async function startupPage(id: string, roleId?: string) {
  const s = await pageRole("startups");
  if (s.subjectId !== id) notFound();
  if (roleId) {
    await ready();
    const [row] = await db.select({ id: roles.id }).from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!row) notFound();
    try { await requireRoleEdit(roleId); } catch { notFound(); }
  }
}
export async function startupView(id: string): Promise<{ access: StartupAccess; owner: boolean; copy: boolean }> {
  await startupPage(id);
  return { access: "edit" as const, owner: true, copy: false };
}
export async function openStartup(id: string, roleId?: string | null) {
  await startupPage(id, roleId ?? undefined);
  return `/startup/${id}${roleId ? `/roles/${roleId}` : ""}`;
}
export async function visibleIds<T extends { id: string }>(rows: T[]): Promise<T[]> {
  const s = await pilotSession();
  return s?.role === "startups" ? rows.filter((r) => r.id === s.subjectId) : [];
}
export async function myStudents(rows: { id: string }[]): Promise<Set<string>> {
  const s = await pilotSession();
  return new Set(s?.role === "students" ? rows.filter((r) => r.id === s.subjectId).map((r) => r.id) : []);
}
export async function copyBySample(): Promise<Map<string, string>> { return new Map(); }
export async function introSeer(): Promise<Seer> { return new Set(); }

// Old edit links and sample copies cannot grant access in the pilot.
export async function grantOwnership(_kind: "student" | "startup", _id: string): Promise<void> {}
export async function claimOwnership(_id: string, _key: string): Promise<string> { throw new NotOwnerError(); }
export async function ownerLink(_id: string): Promise<string> { throw new NotOwnerError(); }
export async function startOverCopy(_id: string): Promise<string> { throw new NotOwnerError(); }
