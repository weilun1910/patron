/**
 * Which files a source may open on this server.
 *
 * - A student's PDF: data/uploads/<studentId>/<file>, or the legacy flat data/uploads/<file> for sources already
 *   in the database. Relative paths only, no "..", no backslashes, and the real path (after symlinks) must stay
 *   inside that folder.
 * - Fixture files (sample packs, fixture PDFs) under fixtures/students/: only when the seed sets ctx.allowFixtures.
 *   Outside a seed, a fixture locator raises FixtureSourceError so the build keeps what the seed stored.
 * There is no list of candidate paths tried in order: one locator resolves to one path or is refused.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { FixtureSourceError, SkipSourceError, type ReadContext } from "./types";

export const UPLOADS_DIR = "data/uploads";
export const FIXTURES_DIR = "fixtures/students";

const NOT_ALLOWED = "Patron only reads PDFs you uploaded to your profile.";

function inside(child: string, dir: string): boolean {
  const rel = path.relative(dir, child);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** True when the locator has the shape the public upload flow produces for this student. */
export function isOwnUploadLocator(locator: string, studentId: string): boolean {
  const m = locator.match(/^data\/uploads\/([^/\\]+)\/([^/\\]+)$/);
  return !!m && m[1] === studentId && !m[2].startsWith(".") && !locator.includes("\0");
}

/**
 * Resolves a file locator to an absolute path, or throws (SkipSourceError with a plain reason, FixtureSourceError
 * for fixture files outside a seed). Pure: does not touch the disk.
 */
export function resolveSourcePath(locator: string, ctx: ReadContext, kind: "pdf" | "sample_pack"): { abs: string; dir: string } {
  const loc = locator.trim();
  const root = path.resolve(ctx.rootDir);
  const fixtures = path.resolve(root, FIXTURES_DIR);
  const uploads = path.resolve(root, UPLOADS_DIR);
  if (!loc || loc.includes("\0")) throw new SkipSourceError(NOT_ALLOWED);

  if (ctx.allowFixtures) {
    const abs = path.resolve(root, loc);
    if (inside(abs, fixtures)) return { abs, dir: fixtures };
    if (kind === "pdf" && inside(abs, uploads)) return { abs, dir: uploads };
    throw new SkipSourceError("This file is outside the folders Patron reads.");
  }

  const looksLikeFixture = loc.replace(/^\.\//, "").startsWith(`${FIXTURES_DIR}/`);
  if (kind === "sample_pack" || (looksLikeFixture && !loc.includes(".."))) throw new FixtureSourceError();
  if (path.isAbsolute(loc) || loc.includes("\\") || loc.split("/").includes("..")) throw new SkipSourceError(NOT_ALLOWED);

  const own = path.resolve(uploads, ctx.studentId);
  if (isOwnUploadLocator(loc, ctx.studentId)) {
    const abs = path.resolve(root, loc);
    if (inside(abs, own)) return { abs, dir: own };
  }
  // Legacy: sources saved before uploads were per student.
  const flat = loc.match(/^data\/uploads\/([^/]+)$/);
  if (flat && !flat[1].startsWith(".")) {
    const abs = path.resolve(root, loc);
    if (path.dirname(abs) === uploads) return { abs, dir: uploads };
  }
  throw new SkipSourceError(NOT_ALLOWED);
}

/** Reads a resolved file, refusing it if a symlink points outside its folder. */
export async function readResolved(r: { abs: string; dir: string }, notFound: string): Promise<Buffer> {
  let real: string;
  try {
    real = await fs.realpath(r.abs);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new SkipSourceError(notFound);
    throw e;
  }
  const realDir = await fs.realpath(r.dir).catch(() => r.dir);
  if (!inside(real, realDir)) throw new SkipSourceError(NOT_ALLOWED);
  return fs.readFile(real);
}
