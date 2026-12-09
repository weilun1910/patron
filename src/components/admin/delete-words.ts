/** The plain sentences the Delete for good box shows, from what deletePreview counted. Server-safe. */
import { plural } from "@/components/ui";
import type { DeletePreview } from "@/server/admin";

function list(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function deleteWords(p: DeletePreview): { goes: string; stays: string[]; reseed: string | null } {
  const n = (table: string) => p.rows[table] ?? 0;
  const part = (count: number, one: string, many?: string) => (count ? plural(count, one, many) : null);
  const total = Object.values(p.rows).reduce((a, b) => a + b, 0);
  const all = `In all, Patron deletes ${plural(total, "saved record")}${p.files ? ` and ${plural(p.files, "file")}` : ""}. This can't be undone.`;
  if (p.kind === "student") {
    const parts = [
      part(n("sources"), "source"),
      part(p.files, "uploaded file"),
      part(n("evidence"), "piece of evidence", "pieces of evidence"),
      part(n("profile_runs"), "profile build"),
      part(n("candidates"), "shortlist card"),
      part(n("intros"), "intro"),
      part(n("llm_cache"), "saved model answer about a private repo", "saved model answers about their private repos"),
    ].filter((x): x is string => !!x);
    const github = n("github_connections") ? " Patron also takes itself off their GitHub account." : "";
    return {
      goes: `${parts.length ? `This deletes ${p.name}'s profile along with ${list(parts)}.` : `This deletes ${p.name}'s profile. Nothing else is saved for it.`}${github} ${all}`,
      stays: [
        n("llm_cache")
          ? "Patron's other saved model answers stay. They aren't filed by person, so Patron can't pick out the ones about this profile."
          : "Patron's saved model answers stay. They aren't filed by person, so Patron can't pick out the ones about this profile.",
        "Your own log of what you did here keeps the name.",
      ],
      reseed: p.fromSeed ? "This is a sample from the seed files, so the next npm run seed:students makes it again." : null,
    };
  }
  const parts = [
    part(n("roles"), "role"),
    part(n("match_runs"), "search", "searches"),
    part(n("candidates"), "shortlist card"),
    part(n("intros"), "intro"),
    part(n("founder_feedback"), "piece of feedback", "pieces of feedback"),
  ].filter((x): x is string => !!x);
  return {
    goes: `${parts.length ? `This deletes ${p.name} along with ${list(parts)}.` : `This deletes ${p.name}. Nothing else is saved for it.`} The students it shortlisted keep their profiles. ${all}`,
    stays: [
      "Patron's saved model answers stay. They aren't filed by startup, so Patron can't pick out the ones about this one.",
      "Your own log of what you did here keeps the name.",
    ],
    reseed: p.fromSeed ? "This is a sample from the seed files, so npm run seed:startups -- --reparse makes it again." : null,
  };
}
