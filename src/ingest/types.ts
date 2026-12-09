import type { Artifact, Trust } from "../core/types";

/** What a reader returns for one fetched document, before it is scrubbed and stored. */
export interface FetchedArtifact {
  kind: Artifact["kind"];
  title: string;
  url: string | null;
  text: string;
  trust: Trust;
  meta: Record<string, unknown>;
}

/** Context a reader may need about the student (GitHub handles for commit share, the fixture folder for packs). */
export interface ReadContext {
  studentId: string;
  githubHandles: string[];
  /** Repo root, for resolving file paths. */
  rootDir: string;
  /**
   * Set only by the seed scripts. Allows reading files under fixtures/students/ (sample packs and fixture PDFs).
   * Without it, a PDF is opened only from data/uploads/<studentId>/ (or the legacy flat data/uploads/<file>).
   */
  allowFixtures?: boolean;
  /**
   * Set only when reading a private repo the student picked (src/profile/private-repos.ts): a one-hour installation
   * token cut down to this one repo, the GitHub login the student connected (whose commits are theirs) and the repo id.
   */
  github?: {
    token: string;
    login: string;
    repoId: string;
    /** Files the student unticked before the first read: never opened or named. */
    skipPaths?: string[];
  };
}

/** A source Patron skips with a plain, student-facing reason (the message is safe to show). */
export class SkipSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SkipSourceError";
  }
}

/**
 * A fixture file (sample pack or fixture PDF) outside a seed run. Builds keep what the seed stored for the source
 * instead of failing it; rechecks treat it as unchanged.
 */
export class FixtureSourceError extends SkipSourceError {
  constructor() {
    super("This sample file is only read by the seed script, so Patron kept what it read before.");
    this.name = "FixtureSourceError";
  }
}

/**
 * Private terms: names that must never be read, named or surfaced anywhere (owner's rule).
 * They live only in the env var PATRON_PRIVATE_TERMS (comma-separated, case-insensitive), never in tracked files.
 */
export function privateTerms(): string[] {
  return (process.env.PATRON_PRIVATE_TERMS ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function bannedPatterns(): RegExp[] {
  return privateTerms().map((t) => new RegExp(escapeRe(t), "i"));
}

export function isBanned(s: string | null | undefined): boolean {
  if (!s) return false;
  return bannedPatterns().some((re) => re.test(s));
}

/** Prompt lines forbidding private terms; empty when there are none. */
export function privateTermsRule(): string {
  return privateTerms()
    .map((t) => `Never mention anything called "${t}".`)
    .join(" ");
}
