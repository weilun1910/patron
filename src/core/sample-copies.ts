/**
 * Copies of sample startups: how a shared copy of Patron (PATRON_REQUIRE_OWNER=1) keeps one visitor's work on a sample
 * away from everyone else's.
 *
 * With the check on, nobody works on a sample startup directly. Opening one gives the visitor their own copy (the
 * startup and its roles, with no searches), and everything they do happens there. A copy has `sampleOf` set to the
 * sample's id, `isSample` false, and belongs to the browser that opened it, through an owner key like any startup made
 * by hand. Every copy one browser opens shares that browser's key, and the copies that share a key are one visitor's
 * sandbox (see `sandboxOf` in src/intros/sandbox.ts).
 *
 * Sample students stay shared and read-only, so an intro from a copy to a sample student belongs to the visitor who
 * owns the copy: only they see it, only they may answer it as that student, and it counts toward that student's limit
 * of active intros only as that visitor sees it. An intro from a copy to a real student is an ordinary intro.
 *
 * With the check off nothing here runs: no copies are made, and with no copies in the database every rule below
 * keeps every intro, so matching, the seed and the eval behave as before.
 *
 * Pure functions only, so the rules can be tested without a database. Anything that learns from what happens on a
 * startup (feedback, outcomes) should skip copies with `isCopy`, so a visitor's sandbox never feeds anything shared.
 */

/** True for a visitor's own copy of a sample startup. */
export function isCopy(s: { sampleOf?: string | null } | null | undefined): boolean {
  return !!s?.sampleOf;
}

/** The sample a startup stands for: itself if it is a sample, the sample it was copied from if it is a copy, else null. */
export function sampleIdOf(s: { id: string; isSample: boolean; sampleOf?: string | null }): string | null {
  if (s.sampleOf) return s.sampleOf;
  return s.isSample ? s.id : null;
}

/**
 * May someone see this intro, and does it count toward the student's limit for them? `seer` is the set of copies they
 * own: from the browser's cookies on a page, or the copy's sandbox when a search or an approval runs on a copy. An
 * empty set means someone outside every sandbox (a real startup, a sample, the career office).
 *
 * - A real student's intros are all real: everyone who may see the student's intros sees all of them.
 * - A sample student's intro from a copy is part of that copy's sandbox, so only its owner sees it.
 * - A sample student's intro from anything else (the seeded ones, or a startup someone added by hand) is shared.
 */
export function introSeenBy(i: { startupId: string; fromCopy: boolean }, studentIsSample: boolean, seer: ReadonlySet<string>): boolean {
  if (!studentIsSample || !i.fromCopy) return true;
  return seer.has(i.startupId);
}

/** May the owner of `ownedCopies` answer this intro as the student? Only for a sample student, and only from their own copy. */
export function mayAnswerAsSample(i: { startupId: string; fromCopy: boolean }, studentIsSample: boolean, ownedCopies: ReadonlySet<string>): boolean {
  return studentIsSample && i.fromCopy && ownedCopies.has(i.startupId);
}

/** The intros someone sees, given which startups are copies. Keeps the order it was given. */
export function introsSeenBy<T extends { studentId: string; startupId: string }>(
  rows: T[],
  sampleStudents: ReadonlySet<string>,
  copies: ReadonlySet<string>,
  seer: ReadonlySet<string>,
): T[] {
  return rows.filter((r) => introSeenBy({ startupId: r.startupId, fromCopy: copies.has(r.startupId) }, sampleStudents.has(r.studentId), seer));
}

/** The address that opens a sample as the visitor's own copy, optionally on the role with the same title. */
export function openPath(sampleId: string, roleId?: string | null): string {
  return `/startup/${sampleId}/open${roleId ? `?role=${encodeURIComponent(roleId)}` : ""}`;
}

/**
 * Where a startup's row in a list leads. With the check on, a sample leads to this browser's copy of it, or to the
 * route that makes one (`fullLoad`: a plain link, so nothing prefetches it). `copyId` lets a list mark the sample as
 * the one being viewed while the visitor is in their copy.
 */
export function startupLink(
  s: { id: string; isSample: boolean },
  copyBySample: ReadonlyMap<string, string>,
  checkOn: boolean,
): { href: string; fullLoad: boolean; copyId: string | null } {
  if (!checkOn || !s.isSample) return { href: `/startup/${s.id}`, fullLoad: false, copyId: null };
  const copyId = copyBySample.get(s.id) ?? null;
  return copyId ? { href: `/startup/${copyId}`, fullLoad: false, copyId } : { href: openPath(s.id), fullLoad: true, copyId: null };
}

/** The copy's role that stands for `title`: the one role with exactly that title, or null when there isn't exactly one. */
export function roleWithTitle(title: string | null | undefined, roles: Array<{ id: string; title: string }>): string | null {
  if (!title) return null;
  const same = roles.filter((r) => r.title.trim() === title.trim());
  return same.length === 1 ? same[0].id : null;
}

/** What a request header says about a GET: true for a prefetch, which must not make a copy or set a cookie. */
export function isPrefetch(headers: Headers): boolean {
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""} ${headers.get("x-purpose") ?? ""}`.toLowerCase();
  return headers.has("next-router-prefetch") || headers.has("next-router-segment-prefetch") || purpose.includes("prefetch") || purpose.includes("prerender");
}

/* ---------------- what a copy is made of ---------------- */

export interface SampleStartupRow {
  id: string;
  name: string;
  domain: string;
  website: string | null;
  oneLiner: string;
  stage: string;
  headcount: number | null;
  industry: string;
  sourceNote: string | null;
}

/**
 * The copy of a sample startup: the same public facts, verified (the sample's founder isn't there to verify it), not a
 * sample itself, and with no fixture key, so the seed never mistakes it for the sample.
 */
export function copyOfStartup(sample: SampleStartupRow, id: string) {
  return {
    id,
    name: sample.name,
    domain: sample.domain,
    website: sample.website,
    oneLiner: sample.oneLiner,
    stage: sample.stage,
    headcount: sample.headcount,
    industry: sample.industry,
    verified: true,
    isSample: false,
    sourceNote: sample.sourceNote,
    fixtureKey: null,
    sampleOf: sample.id,
  };
}

export interface SampleRoleRow<S = unknown> {
  id: string;
  title: string;
  type: string;
  location: string;
  sourceUrl: string | null;
  rawText: string;
  spec: S;
  shortlistSize: number;
  foldedHash: string | null;
  createdAt: Date;
}

/**
 * The copy of one of the sample's roles: the same posting and requirements, open and not searched yet. foldedHash is
 * kept so the first search doesn't fold the "what great looks like" answers in a second time: that would change the
 * requirements, and with them every saved model answer the search could replay. createdAt is kept so the roles list
 * in the same order as the sample's.
 */
export function copyOfRole<S>(role: SampleRoleRow<S>, id: string, startupId: string) {
  return {
    id,
    startupId,
    title: role.title,
    type: role.type,
    location: role.location,
    sourceUrl: role.sourceUrl,
    rawText: role.rawText,
    spec: structuredClone(role.spec),
    shortlistSize: role.shortlistSize,
    status: "open",
    foldedHash: role.foldedHash,
    fixtureKey: null,
    createdAt: role.createdAt,
  };
}
