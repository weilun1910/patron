/**
 * Deterministic helpers for role parsing: boilerplate stripping, internship detection and the requirement lint.
 */

const BOILER_HEADING =
  /^(#+\s*)?(benefits|perks|perks (and|&) benefits|benefits (and|&) perks|what we offer|what you('|’)ll get|what you get|compensation( (and|&) benefits)?|salary|pay (range|transparency)|equal (employment )?opportunity|eeo|diversity( (and|&) inclusion)?( statement)?|accommodations?|reasonable accommodations?|privacy( notice| policy)?|applicant privacy|e-verify|how to apply|application process|our (interview|hiring) process|interview process|visa|work authorization|legal|disclaimer|recruit(ing|ment) (fraud|scam)s?|notice to (agencies|recruiters))\b.*$/i;

const BOILER_SENTENCE =
  /(equal (employment )?opportunity|without regard to|regardless of (race|age|gender|sex)|race, (color|colour)|sexual orientation|gender identity|national origin|veteran status|protected (veteran|class|characteristic)|reasonable accommodation|e-verify|fair chance|arrest (and|&) conviction|pay transparency|salary range|base salary|compensation range|401\(?k\)?|health(, dental| insurance)|dental|vision insurance|paid time off|\bpto\b|unlimited vacation|parental leave|commuter benefits|equity package|stock options|wellness stipend|learning stipend|catered (lunch|meals)|we do not accept unsolicited|recruitment agencies|privacy policy|applicant data|by submitting your application)/i;

function isHeading(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (/^#+\s/.test(t)) return true;
  if (t.length <= 60 && /:$/.test(t)) return true;
  if (t.length <= 50 && /^[A-Z0-9 &'’/,-]+$/.test(t) && /[A-Z]{3}/.test(t)) return true;
  if (t.length <= 60 && /^\*\*[^*]+\*\*:?$/.test(t)) return true;
  return false;
}

/** Removes benefits, EEO, compensation and application boilerplate. Keeps the role and requirement text. */
export function stripBoilerplate(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let skipping = false;
  for (const line of lines) {
    const t = line.trim().replace(/^\*\*|\*\*:?$/g, "");
    if (isHeading(line)) {
      skipping = BOILER_HEADING.test(t.replace(/:$/, "").replace(/^#+\s*/, ""));
      if (skipping) continue;
    }
    if (skipping) continue;
    // Drop single boilerplate sentences inside otherwise useful paragraphs.
    if (BOILER_SENTENCE.test(line)) {
      const kept = line
        .split(/(?<=[.!?])\s+/)
        .filter((s) => !BOILER_SENTENCE.test(s))
        .join(" ");
      if (kept.trim().length > 20) out.push(kept);
      continue;
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Internship or full time, from the title first, then the opening of the posting. */
export function detectRoleType(title: string, text: string): { type: "internship" | "full_time"; confident: boolean } {
  const intern = /\b(intern|interns|internship|internships|co-?op|summer (analyst|associate|fellow|engineer|program))\b/i;
  if (intern.test(title)) return { type: "internship", confident: true };
  if (/\b(new grad|new graduate|full[- ]time)\b/i.test(title)) return { type: "full_time", confident: true };
  const head = text.slice(0, 1500);
  if (/\b(this (is an?|role is an?) (paid )?(summer )?internship|internship (program|position|role)|12-week|10-week|summer 20\d\d (internship|intern))\b/i.test(head)) {
    return { type: "internship", confident: true };
  }
  if (/\b(full[- ]time|salary|base pay)\b/i.test(head)) return { type: "full_time", confident: false };
  return { type: "full_time", confident: false };
}

const KEYWORD_OPENERS =
  /^(proficien|experience (with|in)|\d+\+? years|knowledge of|familiar|strong (knowledge|understanding|experience|skills?)|excellent|ability to|understanding of|expertise in|fluency in|fluent in|comfortable with|skilled in|background in|degree in|bachelor|master|bs\/ms|b\.s\.|m\.s\.|phd|must have|must be|you have|you are|you('|’)re|we('|’)re looking)/i;

const BOILER_WORDS = /(equal opportunity|benefits|401k|salary|dental|visa sponsorship|pto)\b/i;

export function requirementIssues(text: string): string[] {
  const t = text.trim();
  const issues: string[] = [];
  if (!/^has\b/i.test(t)) issues.push(`does not start with "Has" (phrase it as something the person has done)`);
  if (KEYWORD_OPENERS.test(t.replace(/^has\s+/i, ""))) issues.push("reads like a keyword or credential, not something done");
  if (/\b\d+\+?\s*(years|yrs)\b/i.test(t)) issues.push("asks for years of experience; say what that experience produces instead");
  if (BOILER_WORDS.test(t)) issues.push("is boilerplate, not a requirement");
  if (t.length > 160) issues.push("is too long (keep it under 160 characters)");
  if (t.length < 15) issues.push("is too short to be checkable");
  return issues;
}
