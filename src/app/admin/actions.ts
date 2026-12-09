"use server";

/**
 * The admin page's writes. Each one checks for itself that the visitor is the admin (src/server/admin-access.ts)
 * before anything else, and is not found for anyone else. Problems come back as values, as in
 * src/app/server-actions.ts, so their message survives a production build.
 */
import { type Failed, publicMessage } from "@/lib/action-result";
import { requireAdmin } from "@/server/admin-access";
import { deleteForGood, openWorkspace, putBackSubject, removeSubject, subjectKindOf } from "@/server/admin";
import { sitePassed } from "@/server/site-pass";

async function admin<T>(fn: () => Promise<T>): Promise<T | Failed> {
  // Outside the try on purpose: anyone who isn't the admin gets not found, never a message.
  await requireAdmin();
  if (!(await sitePassed())) return { failed: "Type the team passcode first. Reload the page to get to it." };
  try {
    return await fn();
  } catch (e) {
    console.error("[admin]", e);
    return { failed: publicMessage(e) };
  }
}

/** Only ids shaped like a student's or a startup's, so nothing else reaches a query. */
function subjectId(id: unknown): string {
  const s = String(id ?? "");
  if (!/^(stu|su)_[a-zA-Z0-9_-]{1,60}$/.test(s)) throw new Error("Patron couldn't find that profile.");
  return s;
}

export async function removeAction(id: string) {
  return admin(async () => {
    const sid = subjectId(id);
    await removeSubject(subjectKindOf(sid), sid);
    return { ok: true as const };
  });
}

export async function putBackAction(id: string) {
  return admin(async () => {
    const sid = subjectId(id);
    return putBackSubject(subjectKindOf(sid), sid);
  });
}

/** Only on a removed row, and only when the typed name matches (src/server/admin.ts). */
export async function deleteForGoodAction(id: string, typedName: string) {
  return admin(async () => {
    const sid = subjectId(id);
    return deleteForGood(subjectKindOf(sid), sid, String(typedName ?? ""));
  });
}

/** Online with the owner check on, grants edit rights to this one workspace and logs it (src/server/admin.ts). */
export async function openWorkspaceAction(id: string) {
  return admin(async () => {
    const sid = subjectId(id);
    return openWorkspace(subjectKindOf(sid), sid);
  });
}
