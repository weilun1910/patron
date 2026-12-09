/**
 * The admin page's activity feed (src/app/admin/(portal)/activity). Each line uses a recorded event time.
 * For publication, only transitions recorded since profile_publications was added have a known time.
 *
 * A line about a visitor's copy of a sample startup (src/core/sample-copies.ts) says so: the page names it "a visitor's
 * copy of Letta". Making a copy is one line, "A visitor opened Letta and got their own copy", without a line for its
 * edit key or for each role it copied from the sample.
 *
 * What it never shows: source text, evidence quotes, uploaded files, model prompts or answers, founder notes,
 * feedback reasons or check-in notes. A private source is "a private repo" with no name. Errors are trimmed to the
 * short sentence a person may see (publicMessage).
 */
import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db, ready } from "@/db/client";
import { publicMessage } from "@/lib/action-result";
import { wantsOf } from "./admin";

export const FEED_KINDS = ["profiles", "sources", "builds", "startups", "searches", "intros", "feedback", "keys", "admin"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];

export interface FeedSubject {
  id: string;
  name: string;
  kind: "student" | "startup";
  isSample: boolean;
  removed: boolean;
  /** False once it was deleted for good: only the admin's own log still has its name. */
  exists: boolean;
  /** A visitor's copy of a sample startup, named "a visitor's copy of ..." on the page. */
  copy: boolean;
}

export interface FeedItem {
  key: string;
  at: string;
  kind: FeedKind;
  /** What happened, as one sentence. Names come from `subjects` and are put in by the page where {0} and {1} stand. */
  text: string;
  detail: string | null;
  tone: "neutral" | "good" | "bad";
  subjects: FeedSubject[];
}

export interface FeedPage {
  items: FeedItem[];
  /** Pass back as `before` for the next, older page. Null on the last page. */
  next: string | null;
}

type Cursor = { at: number; key: string };

export function encodeCursor(c: Cursor): string {
  return Buffer.from(`${c.at}|${c.key}`, "utf8").toString("base64url");
}

export function decodeCursor(s: string | null | undefined): Cursor | null {
  if (!s) return null;
  try {
    const [at, ...rest] = Buffer.from(s, "base64url").toString("utf8").split("|");
    const n = Number(at);
    const key = rest.join("|");
    return Number.isFinite(n) && key ? { at: n, key } : null;
  } catch {
    return null;
  }
}

export type Row = Record<string, unknown> & { k: string; at_ms: string | number };

/**
 * One source of events. `at` is a timestamp column and `id` the row's id; the key is "<prefix>:<id>", compared
 * byte by byte so pages line up with JavaScript's order. Everything is cut to the millisecond, as JavaScript dates are.
 */
function source(prefix: string, at: SQL, id: SQL, select: SQL, from: SQL, where: SQL[], cursor: Cursor | null, limit: number): Promise<Row[]> {
  const atMs = sql`(extract(epoch from date_trunc('milliseconds', ${at})) * 1000)::bigint`;
  const key = sql`(${prefix} || ':' || ${id}) collate "C"`;
  const conds = [sql`${at} is not null`, ...where];
  if (cursor) conds.push(sql`(${atMs} < ${cursor.at} or (${atMs} = ${cursor.at} and ${key} < ${cursor.key}))`);
  return db.execute(sql`select ${key} as k, ${atMs} as at_ms, ${select} from ${from} where ${sql.join(conds, sql` and `)} order by ${atMs} desc, ${key} desc limit ${limit}`) as unknown as Promise<Row[]>;
}

const SOURCE_WORD: Record<string, string> = { github_repo: "a GitHub repo", url: "a link", pdf: "a PDF", text: "a note in their own words", sample_pack: "sample documents" };
const OUTCOME_WORD: Record<string, string> = { conversation: "had a first conversation with", interviewed: "interviewed with", offer: "got an offer from", hired: "was hired by" };

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function seconds(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 90 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

function plural(n: number, one: string, many = one + "s") {
  return `${n} ${n === 1 ? one : many}`;
}

function list(parts: string[]): string {
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** A failure as the person saw it. Only the short public sentence, never the raw error. */
function saw(error: unknown, who: string): string {
  return `${who} saw: "${publicMessage(error)}"`;
}

/** Why an intro closed, from the reasons src/intros/intros.ts writes. */
function closedBecause(reason: string): string | null {
  if (!reason) return null;
  if (reason === "hired") return "The student was hired.";
  if (reason === "student withdrew") return "The student withdrew.";
  const m = reason.match(/^(student|startup) said not worth continuing$/);
  if (m) return `The ${m[1]} said it wasn't worth continuing.`;
  return null;
}

/** The newest events first, `limit` at a time. `who` keeps only events about one student or startup. */
export async function activityFeed(opts: { kind?: FeedKind | null; who?: string | null; before?: string | null; limit?: number } = {}): Promise<FeedPage> {
  await ready();
  const limit = Math.max(1, Math.min(100, opts.limit ?? 40));
  const cursor = decodeCursor(opts.before);
  const want = (k: FeedKind) => !opts.kind || opts.kind === k;
  const who = opts.who?.trim() || null;
  const n = limit + 1;
  const about = (col: SQL) => (who ? [sql`${col} = ${who}`] : []);
  const either = (a: SQL, b: SQL) => (who ? [sql`(${a} = ${who} or ${b} = ${who})`] : []);
  // Does the sources table mark private repos yet (the private-repos change)? Without the column, nothing is private.
  const hasAccess = want("sources") ? ((await db.execute(sql`select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'sources' and column_name = 'access'`)) as unknown as unknown[]).length > 0 : false;

  const stu = sql`st.id as stu_id, st.name as stu_name, st.is_sample as stu_sample, st.removed_at is not null as stu_removed`;
  const su = sql`su.id as su_id, su.name as su_name, su.is_sample as su_sample, su.removed_at is not null as su_removed, su.sample_of is not null as su_copy`;
  const queries: Array<Promise<Row[]>> = [];

  if (want("profiles")) {
    queries.push(source("a-profile", sql`st.created_at`, sql`st.id`, sql`${stu}, st.class_year, st.major, st.preferences`, sql`students st`, about(sql`st.id`), cursor, n));
    queries.push(source("a-published", sql`p.at`, sql`p.id`, stu, sql`profile_publications p join students st on st.id = p.student_id`, about(sql`st.id`), cursor, n));
  }
  if (want("sources")) {
    queries.push(
      source(
        "b-source",
        sql`s.created_at`,
        sql`s.id`,
        sql`${stu}, s.kind as source_kind, s.label as source_label, ${hasAccess ? sql.raw("s.access") : sql`null`} as source_access`,
        sql`sources s join students st on st.id = s.student_id`,
        about(sql`s.student_id`),
        cursor,
        n,
      ),
    );
  }
  if (want("builds")) {
    queries.push(
      source("c-build", sql`coalesce(r.finished_at, r.started_at)`, sql`r.id`, sql`${stu}, r.kind as run_kind, r.status, r.stats, r.error, r.started_at, r.finished_at`, sql`profile_runs r join students st on st.id = r.student_id`, about(sql`r.student_id`), cursor, n),
    );
  }
  if (want("startups")) {
    queries.push(source("d-startup", sql`su.created_at`, sql`su.id`, sql`${su}, su.stage, su.industry`, sql`startups su`, about(sql`su.id`), cursor, n));
    // A copy's roles keep the sample's dates, so the roles it was made with are older than the copy and left out here.
    queries.push(
      source("e-role", sql`ro.created_at`, sql`ro.id`, sql`${su}, ro.title, ro.type as role_type, ro.status`, sql`roles ro join startups su on su.id = ro.startup_id`, [sql`(su.sample_of is null or ro.created_at >= su.created_at)`, ...about(sql`ro.startup_id`)], cursor, n),
    );
  }
  if (want("searches")) {
    queries.push(
      source(
        "f-search",
        sql`coalesce(mr.finished_at, mr.started_at)`,
        sql`mr.id`,
        sql`${su}, ro.title, mr.status, mr.judged, mr.shortlisted, mr.error, mr.note`,
        sql`match_runs mr join roles ro on ro.id = mr.role_id join startups su on su.id = ro.startup_id`,
        about(sql`ro.startup_id`),
        cursor,
        n,
      ),
    );
  }
  if (want("intros")) {
    const from = sql`intros i join students st on st.id = i.student_id join startups su on su.id = i.startup_id join roles ro on ro.id = i.role_id`;
    const sel = sql`${stu}, ${su}, ro.title, i.status, i.closed_reason`;
    const w = either(sql`i.student_id`, sql`i.startup_id`);
    queries.push(source("g-asked", sql`i.requested_at`, sql`i.id`, sel, from, w, cursor, n));
    queries.push(source("h-answered", sql`i.responded_at`, sql`i.id`, sel, from, w, cursor, n));
    queries.push(source("i-closed", sql`i.closed_at`, sql`i.id`, sel, from, w, cursor, n));
    queries.push(
      source(
        "j-checkin",
        sql`c.created_at`,
        sql`c.id`,
        sql`${stu}, ${su}, c.side, c.worth_continuing`,
        sql`check_ins c join intros i on i.id = c.intro_id join students st on st.id = i.student_id join startups su on su.id = i.startup_id`,
        w,
        cursor,
        n,
      ),
    );
    queries.push(
      source(
        "k-outcome",
        sql`o.at`,
        sql`o.id`,
        sql`${stu}, ${su}, o.stage`,
        sql`outcomes o join intros i on i.id = o.intro_id join students st on st.id = i.student_id join startups su on su.id = i.startup_id`,
        w,
        cursor,
        n,
      ),
    );
  }
  if (want("feedback")) {
    queries.push(
      source(
        "l-feedback",
        sql`f.created_at`,
        sql`f.id`,
        sql`${stu}, ${su}, ro.title, f.verdict`,
        sql`founder_feedback f join students st on st.id = f.student_id join roles ro on ro.id = f.role_id join startups su on su.id = ro.startup_id`,
        either(sql`f.student_id`, sql`ro.startup_id`),
        cursor,
        n,
      ),
    );
  }
  if (want("keys")) {
    queries.push(
      source(
        "m-key",
        sql`k.created_at`,
        sql`k.subject_id`,
        sql`k.kind as key_kind, coalesce(st.id, su.id) as subj_id, coalesce(st.name, su.name) as subj_name, coalesce(st.is_sample, su.is_sample) as subj_sample, coalesce(st.removed_at, su.removed_at) is not null as subj_removed`,
        sql`owner_keys k left join students st on st.id = k.subject_id left join startups su on su.id = k.subject_id`,
        // A copy's key comes with the copy, which has its own line.
        [sql`(st.id is not null or (su.id is not null and su.sample_of is null))`, ...about(sql`k.subject_id`)],
        cursor,
        n,
      ),
    );
  }
  if (want("admin")) {
    queries.push(
      source(
        "n-admin",
        sql`a.at`,
        sql`a.id`,
        sql`a.action, a.subject_kind, a.subject_id, a.subject_name, a.is_sample, a.detail, coalesce(xs.removed_at, xu.removed_at) is not null as subj_removed, (xs.id is not null or xu.id is not null) as subj_exists, (xu.sample_of is not null or (a.detail->>'copyOf') is not null) as subj_copy`,
        sql`admin_actions a left join students xs on a.subject_kind = 'student' and xs.id = a.subject_id left join startups xu on a.subject_kind = 'startup' and xu.id = a.subject_id`,
        about(sql`a.subject_id`),
        cursor,
        n,
      ),
    );
  }

  const rows = (await Promise.all(queries)).flat().map((r) => ({ ...r, at_ms: Number(r.at_ms) }));
  rows.sort((a, b) => b.at_ms - a.at_ms || (a.k < b.k ? 1 : a.k > b.k ? -1 : 0));
  const pageRows = rows.slice(0, limit);
  const items = pageRows.map(feedItem).filter((x): x is FeedItem => !!x);
  const last = pageRows[pageRows.length - 1];
  return { items, next: rows.length > limit && last ? encodeCursor({ at: last.at_ms, key: last.k }) : null };
}

function subjectFrom(r: Record<string, unknown>, p: "stu" | "su" | "subj", kind?: "student" | "startup"): FeedSubject {
  return {
    id: str(r[`${p}_id`]),
    name: str(r[`${p}_name`]),
    kind: kind ?? (p === "stu" ? "student" : "startup"),
    isSample: r[`${p}_sample`] === true,
    removed: r[`${p}_removed`] === true,
    exists: r[`${p}_exists`] !== false,
    copy: r[`${p}_copy`] === true,
  };
}

/** One stored row as a feed line. Exported for tests. */
export function feedItem(r: Row & { at_ms: number }): FeedItem | null {
  const prefix = r.k.slice(0, r.k.indexOf(":"));
  const at = new Date(r.at_ms).toISOString();
  const base = { key: r.k, at, detail: null as string | null, tone: "neutral" as FeedItem["tone"] };
  const s = () => subjectFrom(r, "stu");
  const u = () => subjectFrom(r, "su");
  switch (prefix) {
    case "a-profile": {
      const wants = wantsOf(r.preferences as { roleKinds?: string[]; openTo?: string[] } | null);
      return { ...base, kind: "profiles", subjects: [s()], text: "{0} made a profile.", detail: `Class of ${r.class_year}, ${str(r.major)}.${wants.length ? ` Wants ${list(wants)}.` : ""}` };
    }
    case "a-published":
      return { ...base, kind: "profiles", subjects: [s()], text: "{0} published their profile." };
    case "b-source": {
      const priv = r.source_access === "private";
      return { ...base, kind: "sources", subjects: [s()], text: priv ? "{0} added a private repo." : `{0} added ${SOURCE_WORD[str(r.source_kind)] ?? "a source"}.`, detail: priv ? null : str(r.source_label) || null };
    }
    case "c-build": {
      const stats = (r.stats ?? {}) as Record<string, unknown>;
      const recheck = r.run_kind === "recheck";
      if (r.status === "running") return { ...base, kind: "builds", subjects: [s()], text: recheck ? "Patron started re-checking {0}'s sources." : "Patron started building {0}'s profile." };
      if (r.status === "failed") return { ...base, kind: "builds", tone: "bad", subjects: [s()], text: recheck ? "Re-checking {0}'s sources failed." : "Building {0}'s profile failed.", detail: saw(r.error, "The student") };
      const parts = recheck
        ? [typeof stats.suggestions === "number" ? plural(stats.suggestions, "suggestion") : ""]
        : [typeof stats.nodes === "number" ? plural(stats.nodes, "piece of work", "pieces of work") : "", typeof stats.evidence === "number" ? plural(stats.evidence, "piece of evidence", "pieces of evidence") : ""];
      if (typeof stats.failedSources === "number" && stats.failedSources > 0) parts.push(`${plural(stats.failedSources, "source")} couldn't be read`);
      if (typeof stats.ms === "number") parts.push(`took ${seconds(stats.ms)}`);
      const said = parts.filter(Boolean).join(", ");
      return { ...base, kind: "builds", tone: "good", subjects: [s()], text: recheck ? "Patron re-checked {0}'s sources." : "Patron built {0}'s profile.", detail: said ? said.charAt(0).toUpperCase() + said.slice(1) + "." : null };
    }
    case "d-startup": {
      const x = u();
      // The link still goes to the copy, named by the sample's name, which the sentence already says it's a copy of.
      if (x.copy) return { ...base, kind: "startups", subjects: [{ ...x, copy: false, isSample: true }], text: "A visitor opened {0} and got their own copy." };
      return { ...base, kind: "startups", subjects: [x], text: "{0} joined Patron." };
    }
    case "e-role":
      return { ...base, kind: "startups", subjects: [u()], text: `{0} posted ${r.role_type === "internship" ? "an internship" : "a full-time role"}, ${str(r.title)}.` };
    case "f-search": {
      if (r.status === "running") return { ...base, kind: "searches", subjects: [u()], text: `{0} started a search for ${str(r.title)}.` };
      if (r.status === "failed") return { ...base, kind: "searches", tone: "bad", subjects: [u()], text: `A search by {0} for ${str(r.title)} failed.`, detail: saw(str(r.note) || r.error, "The founder") };
      return { ...base, kind: "searches", tone: "good", subjects: [u()], text: `{0} searched for ${str(r.title)}.`, detail: `Patron judged ${plural(Number(r.judged ?? 0), "student")} and shortlisted ${Number(r.shortlisted ?? 0)}.` };
    }
    case "g-asked":
      return { ...base, kind: "intros", subjects: [u(), s()], text: `{0} asked to meet {1} for ${str(r.title)}.` };
    case "h-answered": {
      // An intro only closes after a yes, so a closed one was approved here.
      const word: Record<string, [string, FeedItem["tone"]]> = { approved: ["{1} said yes to meeting {0}.", "good"], closed: ["{1} said yes to meeting {0}.", "good"], declined: ["{1} said no to meeting {0}.", "bad"], withdrawn: ["{1} withdrew from {0}.", "bad"] };
      const [text, tone] = word[str(r.status)] ?? ["{1} answered {0}.", "neutral"];
      return { ...base, kind: "intros", tone, subjects: [u(), s()], text };
    }
    case "i-closed":
      return { ...base, kind: "intros", subjects: [u(), s()], text: "The intro between {0} and {1} closed.", detail: closedBecause(str(r.closed_reason)) };
    case "j-checkin": {
      const yes = r.worth_continuing === true;
      const text = r.side === "student" ? `{1} said the first conversation with {0} was ${yes ? "" : "not "}worth continuing.` : `{0} said the first conversation with {1} was ${yes ? "" : "not "}worth continuing.`;
      return { ...base, kind: "intros", tone: yes ? "good" : "neutral", subjects: [u(), s()], text };
    }
    case "k-outcome":
      return { ...base, kind: "intros", tone: "good", subjects: [u(), s()], text: `{1} ${OUTCOME_WORD[str(r.stage)] ?? "moved on with"} {0}.` };
    case "l-feedback":
      return { ...base, kind: "feedback", subjects: [u(), s()], text: r.verdict === "would_interview" ? `{0} would interview {1} for ${str(r.title)}.` : `{0} said {1} isn't a fit for ${str(r.title)}.` };
    case "m-key": {
      const kind = r.key_kind === "startup" ? "startup" : "student";
      return { ...base, kind: "keys", subjects: [subjectFrom(r, "subj", kind)], text: kind === "student" ? "Patron made an edit key for {0}'s profile." : "Patron made an edit key for {0}." };
    }
    case "n-admin": {
      const kind = r.subject_kind === "startup" ? "startup" : "student";
      const subject: FeedSubject = { id: str(r.subject_id), name: str(r.subject_name), kind, isSample: r.is_sample === true, removed: r.subj_removed === true, exists: r.subj_exists === true, copy: r.subj_copy === true };
      const d = (r.detail ?? {}) as Record<string, unknown>;
      const num = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : 0);
      switch (r.action) {
        case "remove":
          return { ...base, kind: "admin", tone: "bad", subjects: [subject], text: "You removed {0}." };
        case "put_back":
          return { ...base, kind: "admin", tone: "good", subjects: [subject], text: "You put back {0}.", detail: num("cardsBack") ? `${plural(num("cardsBack"), "shortlist card")} went back in place.` : null };
        case "delete":
          return {
            ...base,
            kind: "admin",
            tone: "bad",
            subjects: [subject],
            text: "You deleted {0} for good.",
            // detail.files counts every upload it tried, and filesFailed the ones it couldn't delete.
            detail: `Patron deleted ${plural(num("rows"), "saved record")}${num("files") - num("filesFailed") ? ` and ${plural(num("files") - num("filesFailed"), "file")}` : ""}.${num("filesFailed") ? ` ${plural(num("filesFailed"), "file")} couldn't be deleted.` : ""}`,
          };
        case "open_workspace":
          return { ...base, kind: "admin", subjects: [subject], text: "You opened {0}'s workspace with edit rights." };
        default:
          return null;
      }
    }
    default:
      return null;
  }
}

/**
 * Everyone the feed can be narrowed to, removed ones included, for the "about" filter. Visitors' copies of sample
 * startups are left out: there can be one per visitor, all with the sample's name.
 */
export async function feedSubjects(): Promise<Array<{ id: string; name: string; kind: "student" | "startup"; removed: boolean }>> {
  await ready();
  const rows = (await db.execute(
    sql`select id, name, 'student' as kind, removed_at is not null as removed from students union all select id, name, 'startup' as kind, removed_at is not null as removed from startups where sample_of is null order by kind desc, name`,
  )) as unknown as Array<{ id: string; name: string; kind: "student" | "startup"; removed: boolean }>;
  return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, removed: r.removed === true }));
}
