/**
 * Where uploaded PDFs and student photos are kept.
 *
 * On a laptop they are files under data/uploads/<studentId>/. A host like Vercel has no disk that lasts from one
 * request to the next, so there they go to a private Vercel Blob store instead, under the same path. The locator
 * saved on the source is the same either way.
 *
 * Blob is used when the project has a store connected. Vercel sets BLOB_STORE_ID when you connect one, and
 * BLOB_READ_WRITE_TOKEN is the long-lived token for reaching the store from a laptop. With neither set, nothing
 * here touches Blob and uploads stay on disk as before.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { SkipSourceError } from "./types";
import { UPLOADS_DIR, readResolved } from "./paths";
import { photoPathname, photoTypeOfKey } from "../core/photo-keys";

type Env = Record<string, string | undefined>;

export function blobConfigured(env: Env = process.env): boolean {
  return !!(env.BLOB_STORE_ID?.trim() || env.BLOB_READ_WRITE_TOKEN?.trim());
}

/**
 * The largest PDF the upload route takes. Vercel refuses a request body over 4.5 MB before Patron sees it, so with
 * Blob on the cap is 4 MB, which leaves room for the rest of the form.
 */
export function uploadLimitBytes(env: Env = process.env): number {
  return blobConfigured(env) ? 4 * 1024 * 1024 : 15 * 1024 * 1024;
}

/**
 * The Blob pathname for a locator the upload flow produced (data/uploads/<studentId>/<file>, or the older flat
 * data/uploads/<file>), or null for anything else. The pathname is the locator itself.
 */
export function uploadPathname(locator: string): string | null {
  const loc = locator.trim();
  if (loc.includes("\0") || loc.includes("\\")) return null;
  const m = loc.match(/^data\/uploads\/(?:([^/]+)\/)?([^/]+)$/);
  if (!m) return null;
  if ((m[1] && (m[1].startsWith(".") || m[1] === "..")) || m[2].startsWith(".")) return null;
  return loc;
}

/** Saves an uploaded PDF at its locator: in Blob when it is configured, otherwise on disk under rootDir. */
export async function saveUpload(locator: string, bytes: Uint8Array, rootDir: string): Promise<void> {
  const pathname = uploadPathname(locator);
  if (!pathname) throw new Error("Not an upload locator.");
  if (blobConfigured()) {
    const { put } = await import("@vercel/blob");
    await put(pathname, Buffer.from(bytes), { access: "private", contentType: "application/pdf", addRandomSuffix: false });
    return;
  }
  const abs = path.resolve(rootDir, pathname);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, bytes);
}

/**
 * Reads a PDF that resolveSourcePath already accepted. Uploads come from Blob when it is configured. Fixture files
 * (seed only) and every file on a laptop without Blob are read from disk as before.
 */
export async function readSourceFile(resolved: { abs: string; dir: string }, rootDir: string, notFound: string): Promise<Buffer> {
  const uploads = path.resolve(rootDir, UPLOADS_DIR);
  const rel = path.relative(path.resolve(rootDir), resolved.abs).split(path.sep).join("/");
  const pathname = uploadPathname(rel);
  const isUpload = !!pathname && (resolved.abs === uploads || resolved.abs.startsWith(uploads + path.sep));
  if (!blobConfigured() || !isUpload || !pathname) return readResolved(resolved, notFound);
  const { get } = await import("@vercel/blob");
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) throw new SkipSourceError(notFound);
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

/** Deletes an uploaded PDF from Blob. Does nothing without Blob, so a laptop keeps its files as before. */
export async function deleteUpload(locator: string): Promise<void> {
  const pathname = uploadPathname(locator);
  if (!pathname || !blobConfigured()) return;
  const { del } = await import("@vercel/blob");
  await del(pathname);
}

/**
 * Deletes one uploaded PDF wherever it is kept: in Blob when it is connected, otherwise from data/uploads under rootDir,
 * along with the student's own folder once it is empty. A locator outside data/uploads is left alone.
 */
export async function removeUploadFile(locator: string, rootDir: string): Promise<void> {
  const pathname = uploadPathname(locator);
  if (!pathname) return;
  if (blobConfigured()) return deleteUpload(pathname);
  const root = path.resolve(rootDir, UPLOADS_DIR);
  const abs = path.resolve(rootDir, pathname);
  if (!abs.startsWith(root + path.sep)) return;
  await fs.rm(abs, { force: true });
  const dir = path.dirname(abs);
  if (dir !== root) await fs.rmdir(dir).catch(() => {});
}

/* ---------------- student photos ---------------- */

// A photo is kept like a PDF: privately in Blob when it is configured, otherwise on disk. Its path is data/photos/<file>
// (photoPathname in src/core/photo-keys.ts), outside public/, so Next never serves it by itself, and outside
// data/uploads/, so it can never be added as a source. Only /api/photo/<file> reads it, after checking who is asking.

/** Saves a photo's bytes under its file name. */
export async function savePhoto(key: string, bytes: Uint8Array, rootDir: string): Promise<void> {
  const pathname = photoPathname(key);
  if (blobConfigured()) {
    const { put } = await import("@vercel/blob");
    await put(pathname, Buffer.from(bytes), { access: "private", contentType: photoTypeOfKey(key), addRandomSuffix: false });
    return;
  }
  const abs = path.resolve(rootDir, pathname);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, bytes);
}

/** A photo's bytes, or null when there is no such file. */
export async function readPhoto(key: string, rootDir: string): Promise<Buffer | null> {
  const pathname = photoPathname(key);
  if (blobConfigured()) {
    const { get } = await import("@vercel/blob");
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return Buffer.from(await new Response(result.stream).arrayBuffer());
  }
  try {
    return await fs.readFile(path.resolve(rootDir, pathname));
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return null;
    throw e;
  }
}

/** Deletes a photo's bytes. A file that is already gone is fine. */
export async function deletePhoto(key: string, rootDir: string): Promise<void> {
  const pathname = photoPathname(key);
  if (blobConfigured()) {
    const { del } = await import("@vercel/blob");
    await del(pathname);
    return;
  }
  await fs.rm(path.resolve(rootDir, pathname), { force: true });
}
