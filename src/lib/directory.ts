import "server-only";
import type { LogoRef } from "@/core/types";
import { photoOf } from "@/core/photos";
import { listStudents } from "@/server/students";
import { listStartups } from "@/server/startups";
import { startupLink } from "@/core/sample-copies";
import { copyBySample, ownerCheckOn, visibleIds } from "@/server/ownership";
import { sitePassed } from "@/server/site-pass";
import { byWhoToChoose } from "@/core/owner-keys";

export interface DirectoryEntry {
  id: string;
  name: string;
  detail: string;
  isSample: boolean;
  /** Where the row leads, when it isn't /<side>/<id>: a sample startup opens the visitor's own copy (src/core/sample-copies.ts). */
  href?: string;
  /** Open `href` with a full page load: the route that makes a copy must never be prefetched. */
  fullLoad?: boolean;
  /** The visitor's copy of this sample, so the picker shows the sample as current while they work in the copy. */
  copyId?: string | null;
  /** A startup's logo (src/core/logos.ts). */
  logo?: LogoRef | null;
  /** A student's photo (src/core/photos.ts). Students only ever reach the student picker, next to their name. */
  photo?: string | null;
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
    const copies = await copyBySample();
    return {
      startups: startups
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => ({ id: s.id, name: s.name, detail: s.oneLiner, isSample: s.isSample, logo: s.logo ?? null, ...startupLink(s, copies, ownerCheckOn()) })),
      error: null,
    };
  } catch (e) {
    return { startups: [], error: e instanceof Error ? e.message : String(e) };
  }
}

/** Who a student can sign in as. Only the student side of the app asks for this. */
export async function loadStudentDirectory(): Promise<DirectoryEntry[]> {
  if (!(await sitePassed())) return [];
  // Everyone sees every profile (src/server/ownership.ts).
  const students = await listStudents();
  return students
    .slice()
    .sort(byWhoToChoose)
    .map((s) => ({ id: s.id, name: s.name, detail: `${s.major}, class of ${s.classYear}`, isSample: s.isSample, photo: photoOf(s.id) }));
}
