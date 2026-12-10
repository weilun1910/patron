import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Storage tests stub the owner check, which also looks for removed profiles on a laptop.
const checkOwner = vi.hoisted(() => vi.fn<(id: string) => Promise<void>>());
vi.mock("../../src/server/ownership", async (orig) => ({ ...await orig<typeof import("../../src/server/ownership")>(), requireStudentEdit: checkOwner }));
vi.mock("server-only", () => ({}));

// A stand-in Blob store: put, get and del act on this map. Nothing here reaches Vercel.
const store = vi.hoisted(() => ({ blobs: new Map<string, { bytes: Buffer; access: string; contentType?: string }>(), calls: [] as string[] }));
vi.mock("@vercel/blob", () => ({
  put: async (pathname: string, body: Buffer, opts: { access: string; contentType?: string; addRandomSuffix?: boolean }) => {
    store.calls.push(`put ${pathname}`);
    if (store.blobs.has(pathname)) throw new Error("This blob already exists");
    store.blobs.set(pathname, { bytes: Buffer.from(body), access: opts.access, contentType: opts.contentType });
    return { pathname, url: `https://store.private.blob.vercel-storage.com/${pathname}` };
  },
  get: async (pathname: string, opts: { access: string }) => {
    store.calls.push(`get ${pathname} ${opts.access}`);
    const b = store.blobs.get(pathname);
    if (!b) return null;
    return { statusCode: 200, stream: new Response(new Uint8Array(b.bytes)).body, blob: { pathname, contentType: b.contentType ?? null } };
  },
  del: async (pathname: string) => {
    store.calls.push(`del ${pathname}`);
    store.blobs.delete(pathname);
  },
}));

import { blobConfigured, deleteUpload, readSourceFile, saveUpload, uploadLimitBytes, uploadPathname } from "../../src/ingest/upload-store";
import { resolveSourcePath } from "../../src/ingest/paths";
import { SkipSourceError } from "../../src/ingest/types";
import { NotOwnerError } from "../../src/server/ownership";
import { POST } from "../../src/app/api/upload/route";

function uploadRequest(studentId: string, bytes: number, name = "resume.pdf") {
  const form = new FormData();
  form.set("studentId", studentId);
  form.set("file", new File([new Uint8Array(bytes)], name, { type: "application/pdf" }));
  return new Request("http://localhost/api/upload", { method: "POST", body: form });
}

beforeEach(() => {
  checkOwner.mockReset().mockResolvedValue(undefined);
  store.blobs.clear();
  store.calls.length = 0;
  vi.stubEnv("BLOB_STORE_ID", "");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
  vi.stubEnv("VERCEL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("which uploads count as uploads", () => {
  it("accepts the per-student and the older flat locators, and nothing else", () => {
    expect(uploadPathname("data/uploads/stu_a1/x-resume.pdf")).toBe("data/uploads/stu_a1/x-resume.pdf");
    expect(uploadPathname("data/uploads/old.pdf")).toBe("data/uploads/old.pdf");
    for (const bad of ["data/uploads/../secret.pdf", "data/uploads/stu_a/../../x.pdf", "data/uploads/stu_a/.hidden", "fixtures/students/a/x.pdf", "/etc/passwd", "data\\uploads\\x.pdf", "data/uploads/a/b/c.pdf", "data/uploads/..", "data/uploads/stu_a/x\0.pdf"]) {
      expect(uploadPathname(bad), bad).toBeNull();
    }
  });
});

describe("Blob switch", () => {
  it("is off with no Blob settings, and the cap stays at 15 MB", () => {
    expect(blobConfigured()).toBe(false);
    expect(uploadLimitBytes()).toBe(15 * 1024 * 1024);
  });

  it("turns on for a connected store (BLOB_STORE_ID) or a read-write token, and the cap drops to 4 MB", () => {
    expect(blobConfigured({ BLOB_STORE_ID: "store_abc" })).toBe(true);
    expect(blobConfigured({ BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_x" })).toBe(true);
    expect(uploadLimitBytes({ BLOB_STORE_ID: "store_abc" })).toBe(4 * 1024 * 1024);
  });
});

describe("with Blob on", () => {
  beforeEach(() => vi.stubEnv("BLOB_STORE_ID", "store_abc"));

  it("the upload route stores the PDF privately at its locator and returns that locator", async () => {
    const res = await POST(uploadRequest("stu_owner1", 1000));
    expect(checkOwner).toHaveBeenCalledWith("stu_owner1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { locator: string; label: string };
    expect(body.locator).toMatch(/^data\/uploads\/stu_owner1\/[a-z0-9]+-resume\.pdf$/);
    expect(body.label).toBe("resume.pdf");
    const saved = store.blobs.get(body.locator);
    expect(saved?.access).toBe("private");
    expect(saved?.contentType).toBe("application/pdf");
    expect(saved?.bytes.length).toBe(1000);
  });

  it("refuses a replacement upload before writing the file when the owner check fails", async () => {
    checkOwner.mockRejectedValueOnce(new NotOwnerError("Only the student who made this profile can change it."));
    const res = await POST(uploadRequest("stu_owner1", 1000));
    expect(res.status).toBe(403);
    expect(store.calls).toEqual([]);
  });

  it("refuses a file over 4 MB before storing anything", async () => {
    const res = await POST(uploadRequest("stu_owner1", 4 * 1024 * 1024 + 1));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("That file is over 4 MB.");
    expect(store.calls).toEqual([]);
  });

  it("reads an uploaded PDF back from Blob, and a missing one is a plain 'not found'", async () => {
    await saveUpload("data/uploads/stu_r/1-cv.pdf", new Uint8Array([1, 2, 3]), "/nowhere");
    const ctx = { studentId: "stu_r", githubHandles: [], rootDir: "/nowhere" };
    const buf = await readSourceFile(resolveSourcePath("data/uploads/stu_r/1-cv.pdf", ctx, "pdf"), ctx.rootDir, "PDF not found: cv.pdf");
    expect([...buf]).toEqual([1, 2, 3]);
    expect(store.calls).toContain("get data/uploads/stu_r/1-cv.pdf private");
    await expect(readSourceFile(resolveSourcePath("data/uploads/stu_r/2-gone.pdf", ctx, "pdf"), ctx.rootDir, "PDF not found: gone.pdf")).rejects.toThrow(
      new SkipSourceError("PDF not found: gone.pdf"),
    );
  });

  it("never asks Blob for a fixture file, which only the seed reads from disk", async () => {
    const ctx = { studentId: "stu_r", githubHandles: [], rootDir: "/nowhere", allowFixtures: true };
    await expect(readSourceFile(resolveSourcePath("fixtures/students/x/a.pdf", ctx, "pdf"), ctx.rootDir, "PDF not found: a.pdf")).rejects.toThrow(SkipSourceError);
    expect(store.calls).toEqual([]);
  });

  it("deletes the blob for an upload locator, and ignores anything else", async () => {
    await saveUpload("data/uploads/stu_d/1-a.pdf", new Uint8Array([9]), "/nowhere");
    await deleteUpload("data/uploads/stu_d/1-a.pdf");
    await deleteUpload("https://example.com/a.pdf");
    expect(store.blobs.size).toBe(0);
    expect(store.calls.filter((c) => c.startsWith("del"))).toEqual(["del data/uploads/stu_d/1-a.pdf"]);
  });
});

describe("with Blob off (a laptop)", () => {
  it("saves to disk under the root, reads it back from disk, and deletes nothing", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "patron-upload-"));
    try {
      await saveUpload("data/uploads/stu_l/1-a.pdf", new Uint8Array([4, 5]), root);
      expect([...(await fs.readFile(path.join(root, "data/uploads/stu_l/1-a.pdf")))]).toEqual([4, 5]);
      const ctx = { studentId: "stu_l", githubHandles: [], rootDir: root };
      expect([...(await readSourceFile(resolveSourcePath("data/uploads/stu_l/1-a.pdf", ctx, "pdf"), root, "nf"))]).toEqual([4, 5]);
      await deleteUpload("data/uploads/stu_l/1-a.pdf");
      expect(await fs.stat(path.join(root, "data/uploads/stu_l/1-a.pdf")).then(() => true)).toBe(true);
      expect(store.calls).toEqual([]);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("on Vercel without a store, the route says plainly that it can't take PDFs instead of losing the file", async () => {
    vi.stubEnv("VERCEL", "1");
    const res = await POST(uploadRequest("stu_owner1", 100));
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toMatch(/can't take PDFs/);
  });
});
