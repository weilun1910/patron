/** Private repo functions the server actions call (server only). The logic is in src/profile/private-repos.ts. */
import "server-only";
import { eq } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { sources } from "@/db/schema";
import { toSource } from "@/profile/store";
import { getPrivateFindings, privateAccessChanged, removeSource, setEvidenceReview, keepPrivateFindings } from "@/profile/service";
import {
  addPrivateRepo,
  connectionView,
  disconnectGithub,
  getConnection,
  listPickableRepos,
  previewPrivateRepoFiles,
  privateReposState,
  refreshPrivateAccess,
  type ConnectionView,
} from "@/profile/private-repos";

export { addPrivateRepo, getPrivateFindings, listPickableRepos, previewPrivateRepoFiles, setEvidenceReview, keepPrivateFindings };

export interface PrivateRepoStatus {
  on: boolean;
  /** Only on a laptop: what to set to turn private repos on. */
  setupHint: string | null;
  connection: ConnectionView | null;
}

/** Whether private repos are on here, and the student's GitHub connection (checked with GitHub at most every 10 minutes). */
export async function privateRepoStatus(studentId: string): Promise<PrivateRepoStatus> {
  const s = privateReposState();
  if (!s.on) {
    return { on: false, setupHint: process.env.NODE_ENV !== "production" ? "Set the GitHub App variables and PATRON_GEMINI_BILLED=1 to turn them on." : null, connection: null };
  }
  if ((await refreshPrivateAccess(studentId, { onlyIfStale: true })).changed) await privateAccessChanged(studentId);
  const c = await getConnection(studentId);
  return { on: true, setupHint: null, connection: c ? connectionView(c) : null };
}

/** Check again: asks GitHub now whether Patron can still open this repo. */
export async function checkPrivateSource(sourceId: string) {
  await ready();
  const [src] = await db.select().from(sources).where(eq(sources.id, sourceId)).limit(1);
  if (!src || src.access !== "private") throw new Error("Patron couldn't find that repo.");
  if ((await refreshPrivateAccess(src.studentId)).changed) await privateAccessChanged(src.studentId);
  const [now] = await db.select().from(sources).where(eq(sources.id, sourceId)).limit(1);
  return toSource(now);
}

export async function disconnect(studentId: string): Promise<void> {
  await disconnectGithub(studentId, removeSource);
}
