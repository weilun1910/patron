/** What a startup says about itself when it joins, and the checks on it. The signed-in form and the public demo share these. */
import type { Stage } from "./types";

export interface StartupForm {
  name: string;
  website: string;
  oneLiner: string;
  stage: Stage | "";
  headcount: string;
  industry: string;
}

export interface StartupDetails {
  name: string;
  website: string | null;
  oneLiner: string;
  stage: Stage;
  headcount: number | null;
  industry: string;
}

export type StartupProblems = Partial<Record<keyof StartupForm, string>>;

export const BLANK_STARTUP: StartupForm = { name: "", website: "", oneLiner: "", stage: "", headcount: "", industry: "" };

function cleanWebsite(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const url = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(url);
    // An email address reads as a username at a site, and nobody should publish a password.
    return u.host.includes(".") && !u.username && !u.password ? u.toString().replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

/** Every problem at once, so nobody fixes one field to be told about the next. `details` is null until there are none. */
export function checkStartup(form: StartupForm): { problems: StartupProblems; details: StartupDetails | null } {
  const problems: StartupProblems = {};
  const website = cleanWebsite(form.website);
  const headcount = form.headcount.trim() ? Number(form.headcount) : null;
  if (!form.name.trim()) problems.name = "Add your company’s name.";
  if (form.website.trim() && !website) problems.website = "That doesn’t look like a website.";
  if (form.oneLiner.trim().length < 8) problems.oneLiner = "Say what you do in a few words.";
  if (headcount !== null && (!Number.isInteger(headcount) || headcount < 1 || headcount > 100000)) problems.headcount = "Use a whole number, like 12.";
  if (!form.industry.trim()) problems.industry = "Add an industry, like fintech or dev tools.";
  if (!form.stage) problems.stage = "Choose your company's stage.";
  if (Object.keys(problems).length || !form.stage) return { problems, details: null };
  return { problems, details: { name: form.name.trim(), website, oneLiner: form.oneLiner.trim(), stage: form.stage, headcount, industry: form.industry.trim() } };
}
