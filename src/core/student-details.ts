/**
 * A student's own details (name, email, class year, major) and who may see their uploaded photo. Pure, so the edit
 * form, the server and the tests read the same rules. The server side is src/server/student-details.ts.
 */
import type { StudentAccess } from "./owner-keys";

/** The class years a student can pick. The onboarding form (src/components/student/onboarding-form.tsx) offers the same two. */
export const CLASS_YEARS = [2027, 2028] as const;

export interface Details {
  name: string;
  email: string;
  classYear: number;
  major: string;
}
export type DetailsProblem = Partial<Record<keyof Details, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LONGEST = { name: 80, email: 120, major: 80 };

/** The details as Patron keeps them: trimmed, spaces run together, the email in lower case. */
export function cleanDetails(v: { name?: unknown; email?: unknown; classYear?: unknown; major?: unknown }): Details {
  const text = (x: unknown) => (typeof x === "string" ? x : "").trim().replace(/\s+/g, " ");
  return { name: text(v.name), email: text(v.email).toLowerCase(), classYear: Number(v.classYear), major: text(v.major) };
}

/**
 * What's wrong with these details, field by field, in the words the form shows. The first three match the onboarding
 * form. `keepYear` is the year the student already has, which stays allowed even when it isn't one of CLASS_YEARS.
 */
export function detailsProblems(v: Details, keepYear?: number): DetailsProblem {
  const out: DetailsProblem = {};
  if (!v.name) out.name = "Add your name. Startups only see it after you approve an intro.";
  else if (v.name.length > LONGEST.name) out.name = "Use a shorter name.";
  if (!EMAIL.test(v.email)) out.email = "That doesn't look like an email address.";
  else if (v.email.length > LONGEST.email) out.email = "Use a shorter email address.";
  if (!v.major) out.major = "Add your major, or what you're planning to major in.";
  else if (v.major.length > LONGEST.major) out.major = "Use a shorter major.";
  const years: number[] = [...CLASS_YEARS, ...(keepYear ? [keepYear] : [])];
  if (!Number.isInteger(v.classYear) || !years.includes(v.classYear)) out.classYear = `Pick ${CLASS_YEARS.join(" or ")}.`;
  return out;
}

/**
 * The stored anonymous headline with its opening ("Junior, engineering.") rebuilt for a new class year or major. That
 * opening is never the model's words: the profile build writes it from these two fields (headlinePrefix in
 * src/profile/lint.ts) and puts the model's sentence after it. So this swaps the structured part and leaves the
 * sentence alone. A headline that doesn't open that way is returned as it is.
 */
export function swapHeadlinePrefix(headline: string | null, nextPrefix: string): string | null {
  if (!headline) return headline;
  const m = /^(Recent graduate|Senior|Junior|Sophomore|First-year), [^.]{1,60}\.(\s+|$)/.exec(headline);
  if (!m) return headline;
  const rest = headline.slice(m[0].length);
  return rest ? `${nextPrefix} ${rest}` : nextPrefix;
}

/**
 * Whether the person asking may get a student's uploaded photo: only someone who may already see that student's name.
 * - nobody, for a photo that isn't on file or a student the admin page removed (the admin excepted);
 * - the admin, who sees every name on the admin page;
 * - anyone on a laptop copy with the owner check off, where every student's own pages are open to the one person using it;
 * - with the check on, whoever may open the student's own pages: the owner (edit), anyone on a sample (view), and a
 *   teammate on a real profile's shared view (shown), all of which show the name at the top;
 * - a founder whose intro with the student is approved, and whose intros page shows the name right now.
 * Everyone else gets the same "not found" as a file that doesn't exist.
 */
export async function mayServePhoto(f: { exists: boolean; removed: boolean; admin: boolean; checkOn: boolean; access: () => Promise<StudentAccess>; approvedIntro: () => Promise<boolean> }): Promise<boolean> {
  if (!f.exists) return false;
  if (f.admin) return true;
  if (f.removed) return false;
  if (!f.checkOn) return true;
  const access = await f.access();
  if (access === "edit" || access === "view" || access === "shown") return true;
  return f.approvedIntro();
}
