"use server";

/**
 * Every write the UI can make. Thin on purpose: each one calls a service function and returns its result.
 * Student actions only ever touch student-side services; founder actions only return founder views.
 *
 * Client components do not import this file. They import src/app/actions.ts, which calls these and puts
 * the message back on a failure. Each action here returns a problem as a value (see guard below), because
 * a production build hides the message of anything thrown on the server.
 *
 * Each one checks first that the visitor may make this change (src/server/ownership.ts). The checks do nothing
 * unless PATRON_REQUIRE_OWNER=1.
 */
import type { Role, StudentPreferences, Intro, FounderFeedback } from "@/core/types";
import { redirect, RedirectType } from "next/navigation";
import { type Failed, isFailed, publicMessage } from "@/lib/action-result";
import * as students from "@/server/students";
import * as startups from "@/server/startups";
import * as owner from "@/server/ownership";
import * as details from "@/server/student-details";
import * as github from "@/server/private-repos";
import { approveSampleIntro } from "@/server/sample-intros";
import { actionRole, createPilotWorkspace } from "@/server/pilot-auth";

async function guard<T>(fn: () => Promise<T>): Promise<T | Failed> {
  // The team passcode, if this copy has one (src/core/site-pass.ts). The proxy checks it too.
  try {
    await actionRole();
    return await fn();
  } catch (e) {
    // The person sees a short sentence. The real error goes to the server log, or it would be lost.
    console.error("[action]", e);
    return { failed: publicMessage(e) };
  }
}

/* ---------- student ---------- */

export async function createStudentAction(input: { name: string; email: string; classYear: number; major: string }) {
  return guard(async () => {
    return createPilotWorkspace("students", (email, writer) => students.createStudent({ ...input, email, isSample: false }, writer));
  });
}
/* Your details, photo and Delete my profile (src/server/student-details.ts). Each one checks the owner itself. */
export async function updateStudentAction(studentId: string, patch: { name?: string; email?: string; classYear?: number; major?: string }) {
  return guard(async () => {
    const session = await actionRole("students");
    if (patch?.email !== undefined && patch.email.trim().toLowerCase() !== session.email) throw new Error("Your email must match your verified Yale email.");
    const s = await details.updateStudent(String(studentId ?? ""), { name: patch?.name, email: patch?.email, classYear: patch?.classYear, major: patch?.major });
    return { name: s.name, email: s.email, classYear: s.classYear, major: s.major };
  });
}
export async function setStudentPhotoAction(studentId: string, form: FormData) {
  return guard(async () => {
    const file = form instanceof FormData ? form.get("photo") : null;
    if (!(file instanceof Blob)) throw new Error("No photo was sent.");
    return details.setStudentPhoto(String(studentId ?? ""), new Uint8Array(await file.arrayBuffer()));
  });
}
export async function removeStudentPhotoAction(studentId: string) {
  return guard(async () => {
    await details.removeStudentPhoto(String(studentId ?? ""));
  });
}
export async function deleteStudentAction(studentId: string, typedName: string): Promise<Failed> {
  const done = await guard(async () => {
    await details.deleteStudent(String(studentId ?? ""), String(typedName ?? ""));
    return { path: "/student" };
  });
  if (isFailed(done)) return done;
  redirect(done.path, RedirectType.replace);
}
const PUBLIC_SOURCE_KINDS = ["github_repo", "url", "pdf", "text"] as const;
export async function addSourceAction(studentId: string, input: { kind: "github_repo" | "url" | "pdf" | "text"; label: string; locator: string }) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    // The types above vanish at runtime, so check again here: only the four kinds a student can add,
    // and a PDF only from this student's own upload folder (never any other path on the server).
    if (!PUBLIC_SOURCE_KINDS.includes(input?.kind)) throw new Error("Patron can't read that kind of source yet.");
    const locator = String(input.locator ?? "").trim();
    if (!locator) throw new Error("Add a link, a file or some text first.");
    if (input.kind === "pdf") {
      const own = `data/uploads/${studentId}/`;
      const file = locator.startsWith(own) ? locator.slice(own.length) : "";
      if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(file)) throw new Error("Upload the PDF again. Patron couldn't find that file.");
    }
    return students.addSource(studentId, { kind: input.kind, label: String(input.label ?? ""), locator });
  });
}
export async function setSourceReadAllowedAction(sourceId: string, allowed: boolean) {
  return guard(async () => {
    await owner.requireSourceEdit(sourceId);
    await students.setSourceReadAllowed(sourceId, allowed);
  });
}
export async function removeSourceAction(sourceId: string) {
  return guard(async () => {
    await owner.requireSourceEdit(sourceId);
    await students.removeSource(sourceId);
  });
}
export async function updateSourceAction(sourceId: string, patch: { label?: string; locator?: string }) {
  return guard(async () => {
    await owner.requireSourceEdit(sourceId);
    return students.updateSource(sourceId, patch);
  });
}
export async function rereadSourceAction(sourceId: string) {
  return guard(async () => {
    await owner.requireSourceEdit(sourceId);
    return students.rereadSource(sourceId);
  });
}
/* ---------- private repos (src/profile/private-repos.ts) ---------- */

export async function privateRepoStatusAction(studentId: string) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    return github.privateRepoStatus(studentId);
  });
}
export async function listPrivateReposAction(studentId: string) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    return github.listPickableRepos(studentId);
  });
}
export async function previewPrivateRepoFilesAction(studentId: string, repoId: string) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    return github.previewPrivateRepoFiles(studentId, String(repoId ?? ""));
  });
}
export async function addPrivateRepoAction(studentId: string, repoId: string, skipPaths: string[] = []) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    return github.addPrivateRepo(studentId, String(repoId ?? ""), undefined, Array.isArray(skipPaths) ? skipPaths : []);
  });
}
export async function checkPrivateSourceAction(sourceId: string) {
  return guard(async () => {
    await owner.requireSourceEdit(sourceId);
    return github.checkPrivateSource(sourceId);
  });
}
export async function getPrivateFindingsAction(sourceId: string) {
  return guard(async () => {
    await owner.requireSourceEdit(sourceId);
    return github.getPrivateFindings(sourceId);
  });
}
export async function keepPrivateFindingsAction(sourceId: string, leaveOut: string[]) {
  return guard(async () => {
    await owner.requireSourceEdit(sourceId);
    return github.keepPrivateFindings(sourceId, Array.isArray(leaveOut) ? leaveOut.map(String) : []);
  });
}
export async function setEvidenceReviewAction(evidenceId: string, review: "approved" | "hidden") {
  return guard(async () => {
    await owner.requireEvidenceEdit(evidenceId);
    await github.setEvidenceReview(evidenceId, review === "hidden" ? "hidden" : "approved");
  });
}
export async function disconnectGithubAction(studentId: string) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    await github.disconnect(studentId);
  });
}
export async function startProfileBuildAction(studentId: string) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    return students.startProfileBuild(studentId);
  });
}
export async function startRecheckAction(studentId: string) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    return students.startRecheck(studentId);
  });
}
export async function setNodeVisibleAction(nodeId: string, visible: boolean) {
  return guard(async () => {
    await owner.requireNodeEdit(nodeId);
    await students.setNodeVisible(nodeId, visible);
  });
}
export async function setNodePinnedAction(nodeId: string, pinned: boolean) {
  return guard(async () => {
    await owner.requireNodeEdit(nodeId);
    await students.setNodePinned(nodeId, pinned);
  });
}
export async function updateNodeAction(nodeId: string, patch: { label?: string; summary?: string }) {
  return guard(async () => {
    await owner.requireNodeEdit(nodeId);
    await students.updateNode(nodeId, patch);
  });
}
export async function removeNodeAction(nodeId: string) {
  return guard(async () => {
    await owner.requireNodeEdit(nodeId);
    await students.removeNode(nodeId);
  });
}
export async function updatePreferencesAction(studentId: string, prefs: StudentPreferences) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    await students.updatePreferences(studentId, prefs);
  });
}
export async function setPublishedAction(studentId: string, published: boolean) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    await students.setPublished(studentId, published);
  });
}
export async function setAutoApplyAction(studentId: string, on: boolean) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    await students.setAutoApply(studentId, on);
  });
}
export async function resolveSuggestionAction(suggestionId: string, accept: boolean) {
  return guard(async () => {
    await owner.requireSuggestionEdit(suggestionId);
    await students.resolveSuggestion(suggestionId, accept);
  });
}
export async function getEvidenceDetailAction(evidenceId: string) {
  return guard(async () => {
    await owner.requireEvidenceRead(evidenceId);
    return students.getEvidenceDetail(evidenceId);
  });
}
export async function respondToIntroAction(introId: string, approve: boolean) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "student");
    const intro = await startups.respondToIntro(introId, approve);
    return { status: intro.status as Intro["status"] };
  });
}
export async function simulateSampleIntroAction(introId: string) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "startup");
    return approveSampleIntro(introId);
  });
}
export async function withdrawFromStartupAction(studentId: string, startupId: string) {
  return guard(async () => {
    await owner.requireStudentEdit(studentId);
    await startups.withdrawFromStartup(studentId, startupId);
  });
}

/* ---------- both sides ---------- */

export async function submitCheckInAction(introId: string, side: "student" | "startup", worthContinuing: boolean, note: string) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, side === "startup" ? "startup" : "student");
    await startups.submitCheckIn(introId, side, worthContinuing, note);
  });
}

/* ---------- startup ---------- */

export async function createStartupAction(input: { name: string; domain: string; oneLiner: string; stage: "pre_seed" | "seed" | "series_a" | "series_b" | "growth"; headcount: number | null; industry: string; website?: string }) {
  return guard(async () => {
    return createPilotWorkspace("startups", (email, writer) => {
      const domain = email.split("@")[1];
      if (input.domain.trim().toLowerCase() !== domain) throw new Error("Use the domain from your verified company email.");
      return startups.createStartup({ ...input, domain, isSample: false, verified: true }, writer);
    });
  });
}
export async function verifyStartupAction(startupId: string, email: string) {
  return guard(async () => {
    await owner.requireStartupEdit(startupId);
    const session = await actionRole("startups");
    if (email.trim().toLowerCase() !== session.email) throw new Error("Use your signed-in company email.");
    return startups.verifyStartup(startupId, session.email);
  });
}
export async function updateStartupAction(startupId: string, patch: Parameters<typeof startups.updateStartup>[1]) {
  return guard(async () => {
    await owner.requireStartupEdit(startupId);
    const startup = await startups.updateStartup(startupId, patch);
    return { id: startup.id };
  });
}
export async function updateWorkStyleAction(startupId: string, style: Parameters<typeof startups.updateWorkStyle>[1]) {
  return guard(async () => {
    await owner.requireStartupEdit(startupId);
    const startup = await startups.updateWorkStyle(startupId, style);
    return { id: startup.id };
  });
}
export async function draftRoleAction(startupId: string, input: { url?: string; text?: string }) {
  return guard(async () => {
    await owner.requireStartupEdit(startupId);
    const role = await startups.draftRole(startupId, input);
    return { id: role.id };
  });
}
export async function updateRoleAction(roleId: string, patch: Partial<Pick<Role, "title" | "type" | "location" | "spec" | "shortlistSize">>) {
  return guard(async () => {
    await owner.requireRoleEdit(roleId);
    const role = await startups.updateRole(roleId, patch);
    return { id: role.id };
  });
}
export async function closeRoleAction(roleId: string) {
  return guard(async () => {
    await owner.requireRoleEdit(roleId);
    const role = await startups.closeRole(roleId);
    return { id: role.id, status: role.status };
  });
}
export async function reopenRoleAction(roleId: string) {
  return guard(async () => {
    await owner.requireRoleEdit(roleId);
    const role = await startups.reopenRole(roleId);
    return { id: role.id, status: role.status };
  });
}
export async function findPeopleAction(roleId: string) {
  return guard(async () => {
    await owner.requireRoleEdit(roleId);
    await startups.openRole(roleId);
    return startups.startMatch(roleId);
  });
}
/**
 * Turns one must have into a nice to have and searches again. It works from the saved role, not from what
 * the founder's tab has, so a tab left open can't undo an edit made somewhere else.
 */
export async function relaxRequirementAction(roleId: string, requirementId: string, expectedText: string) {
  return guard(async () => {
    await owner.requireRoleEdit(roleId);
    // The check, the change and the write happen together under the role's lock, in one place.
    const { runId } = await startups.relaxRequirement(roleId, requirementId, String(expectedText ?? ""));
    return { runId };
  });
}
/** `about` is a requirement id, "not_listed" for something the role doesn't list yet, or "" for neither. */
export async function submitFeedbackAction(candidateId: string, verdict: FounderFeedback["verdict"], reason: string, about?: string) {
  return guard(async () => {
    await owner.requireCandidateEdit(candidateId);
    await startups.submitFeedback(candidateId, verdict, String(reason ?? ""), aboutTag(about));
  });
}
export async function requestIntroAction(candidateId: string, founderNote?: string) {
  return guard(async () => {
    await owner.requireCandidateEdit(candidateId);
    const intro = await startups.requestIntro(candidateId, founderNote);
    return { id: intro.id, status: intro.status };
  });
}
export async function recordOutcomeAction(introId: string, stage: Intro["stage"]) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "startup");
    await startups.recordOutcome(introId, stage);
  });
}
/** `stage` and `outcomeId` are what the founder was looking at, so an Undo from a stale tab can't remove a newer outcome. */
export async function undoOutcomeAction(introId: string, stage?: Intro["stage"], outcomeId?: string | null) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "startup");
    await startups.undoOutcome(introId, stage, outcomeId);
  });
}

const aboutTag = (about?: string) => (about === "not_listed" ? { notListed: true } : { requirementId: about || null });

/** `about` as in submitFeedbackAction. */
export async function endIntroAction(introId: string, endedBy: "startup" | "student" | "role_closed", reason: string, about: string) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "startup");
    await startups.endIntro(introId, endedBy, String(reason ?? ""), aboutTag(about));
  });
}
export async function conversationGuideAction(introId: string) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "startup");
    return startups.getConversationGuide(introId);
  });
}
export async function saveHireReasonAction(introId: string, reason: string, about: string) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "startup");
    await startups.saveHireReason(introId, String(reason ?? ""), aboutTag(about));
  });
}
/** Tries again on a reason Patron couldn't read when it was given. Only the founder who gave it can. */
export async function learnFromReasonAction(kind: string, reasonId: string) {
  return guard(async () => {
    if (kind !== "feedback" && kind !== "ended" && kind !== "hired") throw new Error("Unknown reason.");
    const src = { kind, id: String(reasonId ?? "") } as const;
    await owner.requireReasonEdit(src);
    return (await startups.learnAgain(src)).line;
  });
}
export async function editNoteAction(noteId: string, text: string) {
  return guard(async () => {
    await owner.requireNoteEdit(noteId);
    await startups.editNote(noteId, String(text ?? ""));
  });
}
export async function setNoteOnAction(noteId: string, on: boolean) {
  return guard(async () => {
    await owner.requireNoteEdit(noteId);
    await startups.setNoteOn(noteId, !!on);
  });
}
export async function deleteNoteAction(noteId: string) {
  return guard(async () => {
    await owner.requireNoteEdit(noteId);
    await startups.deleteNote(noteId);
  });
}
export async function applySuggestionAction(noteId: string) {
  return guard(async () => {
    await owner.requireNoteEdit(noteId);
    await startups.applySuggestion(noteId);
  });
}
export async function dismissSuggestionAction(noteId: string) {
  return guard(async () => {
    await owner.requireNoteEdit(noteId);
    await startups.dismissSuggestion(noteId);
  });
}
export async function undoEndingAction(introId: string) {
  return guard(async () => {
    await owner.requireIntroEdit(introId, "startup");
    await startups.undoEnding(introId);
  });
}

/* ---------- owner keys (only with PATRON_REQUIRE_OWNER=1) ---------- */

/** Puts the key from an edit link (/claim/<id>#<key>) in this browser. Returns the page to open next. */
export async function claimOwnershipAction(subjectId: string, key: string) {
  return guard(async () => {
    return { href: await owner.claimOwnership(String(subjectId ?? ""), String(key ?? "")) };
  });
}
/**
 * Deletes this browser's copy of a sample startup with everything done in it, and opens a fresh copy. It ends in a
 * redirect: an action that sets a cookie re-renders the page it was called from, and that page (the deleted copy)
 * would show "not found" until the next one loaded. A redirect renders only the fresh copy, with its new cookie.
 * `replace`, so Back doesn't lead to the deleted copy.
 */
export async function startOverAction(startupId: string): Promise<Failed> {
  const done = await guard(async () => ({ path: await owner.startOverCopy(String(startupId ?? "")) }));
  if (isFailed(done)) return done;
  redirect(done.path, RedirectType.replace);
}
/** The owner's edit link, read from their own cookie, so they can copy it again. */
export async function getOwnerLinkAction(subjectId: string) {
  return guard(async () => {
    return { link: await owner.ownerLink(String(subjectId ?? "")) };
  });
}
