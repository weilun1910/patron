import "server-only";
import { listStudents } from "@/server/students";
import { listStartups } from "@/server/startups";
import { visibleIds } from "@/server/ownership";
import { sitePassed } from "@/server/site-pass";

export interface DirectoryEntry {
  id: string;
  name: string;
  detail: string;
  isSample: boolean;
}

/**
 * The startup names the "viewing as" picker needs, sent with every page. Startups are public; students are
 * not, so their names are never part of a founder or OCS page. The student picker asks for them separately
 * (see loadStudentDirectory) and only on the student side.
 *
 * There is no login in the MVP, so the picker stands in for one. With the owner check on (src/server/ownership.ts),
 * both lists hold only the samples and what this browser made, since nothing else would open.
 */
export async function loadDirectory(): Promise<{ startups: DirectoryEntry[]; error: string | null }> {
  try {
    // Before the team passcode (src/core/site-pass.ts), the top bar on /enter lists nobody.
    if (!(await sitePassed())) return { startups: [], error: null };
    const startups = await visibleIds(await listStartups());
    return {
      startups: startups
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => ({ id: s.id, name: s.name, detail: s.oneLiner, isSample: s.isSample })),
      error: null,
    };
  } catch (e) {
    return { startups: [], error: e instanceof Error ? e.message : String(e) };
  }
}

/** Who a student can sign in as. Only the student side of the app asks for this. */
export async function loadStudentDirectory(): Promise<DirectoryEntry[]> {
  if (!(await sitePassed())) return [];
  const students = await visibleIds(await listStudents());
  return students
    .slice()
    .sort((a, b) => Number(a.isSample) - Number(b.isSample) || a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, name: s.name, detail: `${s.major}, class of ${s.classYear}`, isSample: s.isSample }));
}
