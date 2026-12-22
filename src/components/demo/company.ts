/**
 * The demo's startup, as a visitor set it up. It starts as the made-up clinic software company, and whatever a visitor
 * types over it stays in their browser with the rest of the demo. No server or model reads it.
 */
import { EXAMPLE_MAX, NOT_FOR_MAX, cleanWorkStyle } from "@/core/practices";
import { checkStartup, type StartupDetails, type StartupForm } from "@/core/startup-form";
import { Stage, type WorkStyle } from "@/core/types";
import { POST_INTRO, ROLE, STARTUP } from "../home/sample";
import { plural, stageWord } from "../ui";
import { SAMPLE_STYLE } from "./fit";

export interface DemoCompany extends StartupDetails {
  workStyle: WorkStyle;
}

export const NO_STYLE: WorkStyle = { practices: [], notFor: "" };
export const SAMPLE_COMPANY: DemoCompany = {
  name: STARTUP.name,
  website: null,
  oneLiner: STARTUP.oneLiner,
  stage: "seed",
  headcount: 14,
  industry: STARTUP.industry,
  workStyle: SAMPLE_STYLE,
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const sameStyle = (a: WorkStyle, b: WorkStyle) => same(cleanWorkStyle(a), cleanWorkStyle(b));

export const formOf = ({ name, website, oneLiner, stage, headcount, industry }: StartupDetails): StartupForm => ({
  name, website: website?.replace(/^https:\/\//, "") ?? "", oneLiner, stage, headcount: headcount?.toString() ?? "", industry,
});

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

/** What the browser kept, checked by the form's own rules. Details that no longer pass go back to the sample. */
export function readCompany(value: unknown): DemoCompany {
  if (typeof value !== "object" || value === null) return SAMPLE_COMPANY;
  const from = value as Record<string, unknown>;
  const stage = Stage.safeParse(from.stage);
  const { details } = checkStartup({
    name: text(from.name, 80),
    website: text(from.website, 200),
    oneLiner: text(from.oneLiner, 140),
    stage: stage.success ? stage.data : "",
    headcount: typeof from.headcount === "number" ? String(from.headcount) : "",
    industry: text(from.industry, 80),
  });
  if (!details) return SAMPLE_COMPANY;
  const style = typeof from.workStyle === "object" && from.workStyle !== null ? cleanWorkStyle(from.workStyle as Partial<WorkStyle>) : NO_STYLE;
  const workStyle = { practices: style.practices.map((p) => ({ ...p, example: p.example.slice(0, EXAMPLE_MAX) })), notFor: style.notFor.slice(0, NOT_FOR_MAX) };
  const company: DemoCompany = { ...details, workStyle };
  return same(company, SAMPLE_COMPANY) ? SAMPLE_COMPANY : company;
}

/** The same company apart from what working there is like, so the fictional startup's own lines still fit. */
export const isSampleCompany = (company: DemoCompany) => same(formOf(company), formOf(SAMPLE_COMPANY));

export const peopleWord = (company: StartupDetails) => (company.headcount ? plural(company.headcount, "person", "people") : null);

const sentence = (line: string) => (/[.!?]$/.test(line) ? line : `${line}.`);

/** The two lines above the sample job post. The rest of the post is the same for every startup. */
export function postIntro(company: DemoCompany): [string, string] {
  if (isSampleCompany(company)) return [POST_INTRO[0], POST_INTRO[1]];
  return [`${ROLE.title} at ${company.name}`, `${[stageWord(company.stage), peopleWord(company), ROLE.location].filter(Boolean).join(", ")}. ${sentence(company.oneLiner)}`];
}

/** What the student reads about the sample role. Their request already says what another startup does. */
export const roleSummary = (company: DemoCompany) =>
  isSampleCompany(company) ? ROLE.summary : "This role owns features end to end, from time with front-desk staff to the release.";
export const companyNote = (company: DemoCompany) => (isSampleCompany(company) ? STARTUP.employerNote : sentence(company.oneLiner));
