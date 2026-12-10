import { TEXT_CAP } from "../ingest/text";

// The same fields are accepted when a student adds a source or edits one.
export type PublicSourceKind = "github_repo" | "url" | "pdf" | "text";
export type SourceInput = { kind: PublicSourceKind; label: string; locator: string };
export { TEXT_CAP };
export const CHANGED_SOURCE = "Changed, not read yet";

export function isPublicSourceKind(kind: string): kind is PublicSourceKind {
  return kind === "github_repo" || kind === "url" || kind === "pdf" || kind === "text";
}

export function normalizeSourceInput(studentId: string, input: SourceInput, storedLocator?: string): SourceInput {
  const { kind } = input;
  let locator = String(input.locator ?? "").trim();
  let label = String(input.label ?? "").trim();
  if (!locator) throw new Error("Add a link, a file or some text first.");
  switch (kind) {
    case "github_repo":
      locator = locator.replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/, "");
      if (!/^[\w.-]+\/[\w.-]+$/.test(locator)) throw new Error("Write it as owner/repo, or paste the GitHub link.");
      label ||= `github.com/${locator}`;
      break;
    case "url": {
      if (!/^https?:\/\//i.test(locator)) locator = `https://${locator}`;
      let url;
      try {
        url = new URL(locator);
      } catch {
        throw new Error("That doesn't look like a link.");
      }
      label ||= url.host.replace(/^www\./, "") + (url.pathname === "/" ? "" : url.pathname);
      break;
    }
    case "text":
      if (locator.length < 40) throw new Error("Say a little more, like what you did, who it was for and what came of it.");
      locator = locator.slice(0, TEXT_CAP);
      label ||= "In my words";
      break;
    case "pdf": {
      const own = `data/uploads/${studentId}/`;
      // A label edit may refer to the same PDF from before uploads had per-student folders.
      if (locator !== storedLocator && (!locator.startsWith(own) || !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(locator.slice(own.length)))) {
        throw new Error("Upload the PDF again. Patron couldn't find that file.");
      }
      label ||= locator.split("/").pop() || locator;
      break;
    }
    default:
      throw new Error("Patron can't read that kind of source yet.");
  }
  return { kind, label, locator };
}
