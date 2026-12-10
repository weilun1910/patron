/** OCS dashboard numbers, computed from real rows. The arithmetic is a pure function so it can be tested. */
import { desc, eq, isNotNull } from "drizzle-orm";
import type { OcsStats } from "../core/types";

/** The feed names roles by type only ("an internship", "a full-time role"), never by the founder-written title. */
function roleWord(type: string): string {
  return type === "internship" ? "an internship" : type === "full_time" ? "a full-time role" : "a role";
}
import { db, ready } from "../db/client";
import { candidates, checkIns, intros, matchRuns, outcomeReasons, outcomes, roles, startups } from "../db/schema/matching";
import { evidence, sources, students } from "../db/schema/profile";
import { stageRank } from "../intros/rules";
import type { Seer } from "../intros/sandbox";

export interface OcsRows {
  students: Array<{ id: string; published: boolean }>;
  /** Student ids with at least one source Patron has read and may use, or at least one evidence item. */
  connectedStudentIds: string[];
  startups: Array<{ id: string; name: string; verified: boolean }>;
  /** title is not used in the feed: founder-written text never reaches OCS. */
  roles: Array<{ id: string; startupId: string; title?: string; type: string; status: string }>;
  runs: Array<{ id: string; roleId: string; status: string; startedAt: Date; finishedAt: Date | null; shortlisted: number }>;
  shortlistedCandidates: Array<{ matchRunId: string; roleId: string; verdict: string }>;
  intros: Array<{ id: string; roleId: string; startupId: string; status: string; stage: string; requestedAt: Date; respondedAt: Date | null }>;
  checkIns: Array<{ introId: string; side: string; worthContinuing: boolean; createdAt: Date }>;
  outcomes: Array<{ introId: string; stage: string; at: Date }>;
  /** How intros ended before a hire (outcome_reasons of kind "ended"). The reason is never read here. */
  ended?: Array<{ introId: string; stage: string }>;
}

export function computeOcsStats(r: OcsRows, recentLimit = 12): OcsStats {
  const startupName = new Map(r.startups.map((s) => [s.id, s.name]));
  const role = new Map(r.roles.map((x) => [x.id, x]));
  // Shortlisted = shortlisted cards in the latest finished run of each role (re-runs do not double count).
  const latestDone = new Map<string, { id: string; at: number }>();
  for (const run of r.runs) {
    if (run.status !== "done") continue;
    const at = run.startedAt.getTime();
    const cur = latestDone.get(run.roleId);
    if (!cur || at > cur.at) latestDone.set(run.roleId, { id: run.id, at });
  }
  const latestIds = new Set([...latestDone.values()].map((x) => x.id));
  const shortlisted = r.shortlistedCandidates.filter((c) => latestIds.has(c.matchRunId) && (c.verdict === "shortlisted" || c.verdict === "withdrawn")).length;
  const reached = (stage: string) => r.intros.filter((i) => stageRank(i.stage as never) >= stageRank(stage as never)).length;
  const activeStartups = new Set(r.roles.filter((x) => x.status === "open" || x.status === "matched").map((x) => x.startupId));

  const byStartup = r.startups
    .map((s) => {
      const mine = r.intros.filter((i) => i.startupId === s.id);
      return {
        startupId: s.id,
        name: s.name,
        roles: r.roles.filter((x) => x.startupId === s.id).length,
        intros: mine.length,
        interviews: mine.filter((i) => stageRank(i.stage as never) >= stageRank("interviewed")).length,
        hires: mine.filter((i) => i.stage === "hired").length,
      };
    })
    .sort((a, b) => b.intros - a.intros || b.roles - a.roles || a.name.localeCompare(b.name));

  // Anonymized activity: startups are named (they are customers), students never are.
  const events: Array<{ at: Date; text: string }> = [];
  for (const run of r.runs) {
    if (run.status !== "done" || !run.finishedAt) continue;
    const ro = role.get(run.roleId);
    if (!ro) continue;
    const n = run.shortlisted;
    events.push({ at: run.finishedAt, text: `${startupName.get(ro.startupId) ?? "A startup"} got ${n === 0 ? "no candidates above the bar" : `${n} ${n === 1 ? "candidate" : "candidates"}`} for ${roleWord(ro.type)}` });
  }
  for (const i of r.intros) {
    const name = startupName.get(i.startupId) ?? "A startup";
    const ro = role.get(i.roleId);
    events.push({ at: i.requestedAt, text: `${name} requested an intro for ${ro ? roleWord(ro.type) : "a role"}` });
    if (i.respondedAt && (i.status === "approved" || i.status === "closed")) events.push({ at: i.respondedAt, text: `A student approved an intro with ${name}` });
    if (i.respondedAt && i.status === "declined") events.push({ at: i.respondedAt, text: `A student declined an intro with ${name}` });
  }
  const introById = new Map(r.intros.map((i) => [i.id, i]));
  for (const o of r.outcomes) {
    const i = introById.get(o.introId);
    if (!i || o.stage === "conversation") continue;
    const name = startupName.get(i.startupId) ?? "A startup";
    const verb = o.stage === "interviewed" ? "interviewed a student" : o.stage === "offer" ? "made an offer to a student" : o.stage === "hired" ? "hired a student" : null;
    if (verb) events.push({ at: o.at, text: `${name} ${verb} met through Patron` });
  }
  for (const c of r.checkIns) {
    const i = introById.get(c.introId);
    if (!i) continue;
    const name = startupName.get(i.startupId) ?? "A startup";
    events.push({ at: c.createdAt, text: c.side === "startup" ? `${name} said a first conversation was ${c.worthContinuing ? "worth continuing" : "not worth continuing"}` : `A student said a first conversation with ${name} was ${c.worthContinuing ? "worth continuing" : "not worth continuing"}` });
  }
  events.sort((a, b) => b.at.getTime() - a.at.getTime());
  const endedAt = (stage: string) => (r.ended ?? []).filter((e) => e.stage === stage && introById.has(e.introId)).length;

  return {
    students: {
      signedUp: r.students.length,
      connectedWork: new Set(r.connectedStudentIds.filter((id) => r.students.some((s) => s.id === id))).size,
      published: r.students.filter((s) => s.published).length,
    },
    startups: { active: activeStartups.size, verified: r.startups.filter((s) => s.verified).length },
    roles: { open: r.roles.filter((x) => x.status === "open").length, matched: r.roles.filter((x) => x.status === "matched").length },
    funnel: {
      shortlisted,
      introsRequested: r.intros.length,
      approved: r.intros.filter((i) => i.status === "approved" || i.status === "closed").length,
      declined: r.intros.filter((i) => i.status === "declined").length,
      conversations: reached("conversation"),
      interviews: reached("interviewed"),
      offers: reached("offer"),
      hires: reached("hired"),
    },
    worthContinuing: { yes: r.checkIns.filter((c) => c.worthContinuing).length, no: r.checkIns.filter((c) => !c.worthContinuing).length },
    ended: { none: endedAt("none"), conversation: endedAt("conversation"), interviewed: endedAt("interviewed"), offer: endedAt("offer") },
    byStartup,
    recent: events.slice(0, recentLimit).map((e) => ({ at: e.at.toISOString(), text: e.text })),
  };
}

/**
 * A visitor's copies of sample startups (src/core/sample-copies.ts) are theirs alone: the page leaves out everyone
 * else's copies, with their roles, searches, intros, check-ins, outcomes and endings, and names the visitor's own as
 * "Your copy of ...". `copies` maps each copy to its sample. With `mine` null (the owner check is off, so there is no
 * visitor) every copy is left out: copies are only made with the check on, and their numbers belong to their visitor.
 */
export function withoutOthersCopies(r: OcsRows, copies: ReadonlyMap<string, string>, mine: Seer): OcsRows {
  if (!copies.size) return r;
  const gone = new Set([...copies.keys()].filter((id) => !mine?.has(id)));
  const goneRoles = new Set(r.roles.filter((x) => gone.has(x.startupId)).map((x) => x.id));
  const kept = r.intros.filter((i) => !gone.has(i.startupId));
  const introIds = new Set(kept.map((i) => i.id));
  return {
    ...r,
    startups: r.startups.filter((s) => !gone.has(s.id)).map((s) => (copies.has(s.id) ? { ...s, name: `Your copy of ${s.name}` } : s)),
    roles: r.roles.filter((x) => !goneRoles.has(x.id)),
    runs: r.runs.filter((x) => !goneRoles.has(x.roleId)),
    shortlistedCandidates: r.shortlistedCandidates.filter((c) => !goneRoles.has(c.roleId)),
    intros: kept,
    checkIns: r.checkIns.filter((c) => introIds.has(c.introId)),
    outcomes: r.outcomes.filter((o) => introIds.has(o.introId)),
    ended: r.ended?.filter((e) => introIds.has(e.introId)),
  };
}

/** `mine`: the visitor's copies of sample startups, from introSeer() in src/server/ownership.ts. */
export async function getOcsStats(mine: Seer = null): Promise<OcsStats> {
  await ready();
  const [st, src, ev, su, ro, runs, cands, ins, chk, outs, ended] = await Promise.all([
    db.select({ id: students.id, published: students.published, removedAt: students.removedAt }).from(students),
    db.select({ studentId: sources.studentId, status: sources.status, readAllowed: sources.readAllowed }).from(sources),
    db.selectDistinct({ studentId: evidence.studentId }).from(evidence),
    db.select({ id: startups.id, name: startups.name, verified: startups.verified, removedAt: startups.removedAt }).from(startups),
    db.select({ id: roles.id, startupId: roles.startupId, type: roles.type, status: roles.status }).from(roles),
    db.select({ id: matchRuns.id, roleId: matchRuns.roleId, status: matchRuns.status, startedAt: matchRuns.startedAt, finishedAt: matchRuns.finishedAt, shortlisted: matchRuns.shortlisted }).from(matchRuns).orderBy(desc(matchRuns.startedAt)),
    db.select({ matchRunId: candidates.matchRunId, roleId: candidates.roleId, studentId: candidates.studentId, verdict: candidates.verdict }).from(candidates),
    db.select({ id: intros.id, roleId: intros.roleId, startupId: intros.startupId, studentId: intros.studentId, status: intros.status, stage: intros.stage, requestedAt: intros.requestedAt, respondedAt: intros.respondedAt }).from(intros),
    db.select({ introId: checkIns.introId, side: checkIns.side, worthContinuing: checkIns.worthContinuing, createdAt: checkIns.createdAt }).from(checkIns),
    db.select({ introId: outcomes.introId, stage: outcomes.stage, at: outcomes.at }).from(outcomes),
    db.select({ introId: outcomeReasons.introId, stage: outcomeReasons.stage }).from(outcomeReasons).where(eq(outcomeReasons.kind, "ended")),
  ]);
  const copies = new Map((await db.select({ id: startups.id, sampleOf: startups.sampleOf }).from(startups).where(isNotNull(startups.sampleOf))).map((c) => [c.id, c.sampleOf!]));
  return computeOcsStats(withoutOthersCopies(withoutRemoved({ st, src, ev, su, ro, runs, cands, ins, chk, outs, ended }), copies, mine));
}

type Loaded = {
  st: Array<{ id: string; published: boolean; removedAt: Date | null }>;
  src: Array<{ studentId: string; status: string; readAllowed: boolean }>;
  ev: Array<{ studentId: string }>;
  su: Array<{ id: string; name: string; verified: boolean; removedAt: Date | null }>;
  ro: OcsRows["roles"];
  runs: OcsRows["runs"];
  cands: Array<OcsRows["shortlistedCandidates"][number] & { studentId: string }>;
  ins: Array<OcsRows["intros"][number] & { studentId: string }>;
  chk: OcsRows["checkIns"];
  outs: OcsRows["outcomes"];
  ended?: NonNullable<OcsRows["ended"]>;
};

/**
 * The rows the numbers are made from. Profiles and startups the admin page removed (src/server/admin.ts) are left
 * out, with everything that hangs off them: a removed startup's roles, searches and intros, and a removed student's
 * cards and intros. A student who deleted their own profile (src/server/student-details.ts) has no row any more, and
 * the cards and intros startups keep of them are left out the same way.
 */
export function withoutRemoved(l: Loaded): OcsRows {
  const known = new Set(l.st.map((s) => s.id));
  const goneStudents = new Set([...l.st.filter((s) => s.removedAt).map((s) => s.id), ...[...l.ins, ...l.cands].map((r) => r.studentId).filter((id) => !known.has(id))]);
  const goneStartups = new Set(l.su.filter((s) => s.removedAt).map((s) => s.id));
  const goneRoles = new Set(l.ro.filter((r) => goneStartups.has(r.startupId)).map((r) => r.id));
  const liveIntros = l.ins.filter((i) => !goneStudents.has(i.studentId) && !goneStartups.has(i.startupId));
  const introIds = new Set(liveIntros.map((i) => i.id));
  const connected = new Set<string>([...l.src.filter((s) => s.status === "read" && s.readAllowed).map((s) => s.studentId), ...l.ev.map((e) => e.studentId)]);
  return {
    students: l.st.filter((s) => !goneStudents.has(s.id)).map((s) => ({ id: s.id, published: s.published })),
    connectedStudentIds: [...connected].filter((id) => !goneStudents.has(id)),
    startups: l.su.filter((s) => !goneStartups.has(s.id)).map((s) => ({ id: s.id, name: s.name, verified: s.verified })),
    roles: l.ro.filter((r) => !goneRoles.has(r.id)),
    runs: l.runs.filter((r) => !goneRoles.has(r.roleId)),
    shortlistedCandidates: l.cands
      .filter((c) => (c.verdict === "shortlisted" || c.verdict === "withdrawn") && !goneRoles.has(c.roleId) && !goneStudents.has(c.studentId))
      .map((c) => ({ matchRunId: c.matchRunId, roleId: c.roleId, verdict: c.verdict })),
    intros: liveIntros.map((i) => ({ id: i.id, roleId: i.roleId, startupId: i.startupId, status: i.status, stage: i.stage, requestedAt: i.requestedAt, respondedAt: i.respondedAt })),
    checkIns: l.chk.filter((c) => introIds.has(c.introId)),
    outcomes: l.outs.filter((o) => introIds.has(o.introId)),
    ended: (l.ended ?? []).filter((e) => introIds.has(e.introId)),
  };
}
