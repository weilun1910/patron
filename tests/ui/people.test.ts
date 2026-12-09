/** Student photos: every sample student has one, real students don't, and every file is really there with a credit line. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { photoFiles, photoOf } from "../../src/core/photos";

const ROOT = path.resolve(__dirname, "../..");
const PUBLIC = path.join(ROOT, "public");
// The sample students are the fixture folders, all but felix (only the folder names are read here).
const samples = fs
  .readdirSync(path.join(ROOT, "fixtures/students"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "felix")
  .map((d) => `stu_${d.name}`);

/** Width and height from a JPEG's start-of-frame marker. */
function jpegSize(buf: Buffer): { width: number; height: number } | null {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

describe("photoOf", () => {
  it("gives every sample student a photo of their own", () => {
    expect(samples.length).toBeGreaterThanOrEqual(10);
    const files = samples.map((id) => photoOf(id));
    expect(files.every(Boolean)).toBe(true);
    expect(new Set(files).size).toBe(files.length);
    expect(photoFiles().sort()).toEqual([...files, photoOf("stu_felix")].sort());
  });
  it("gives Felix the photo he supplied, and a file no sample shares", () => {
    const own = photoOf("stu_felix");
    expect(own).toMatch(/^\/people\/[a-z0-9]{8}\.jpg$/);
    expect(samples.map((id) => photoOf(id))).not.toContain(own);
  });
  it("gives other real students and unknown ids no photo", () => {
    expect(photoOf("stu_c9l17kezew4y")).toBeNull();
    expect(photoOf("stu_nobody")).toBeNull();
    expect(photoOf("toString")).toBeNull();
  });
  it("uses random file names that say nothing about the student", () => {
    for (const id of samples) {
      const base = path.basename(photoOf(id)!);
      expect(base).toMatch(/^[a-z0-9]{8}\.(jpg|webp)$/);
      for (const part of id.replace(/^stu_/, "").split("-")) expect(base).not.toContain(part);
    }
  });
});

describe("photo files", () => {
  const credits = fs.readFileSync(path.join(PUBLIC, "people/CREDITS.md"), "utf8");
  it("open the credits by saying the students are made up and the founders have nothing to do with Patron", () => {
    const first = credits.split("\n").find((l) => l && !l.startsWith("#"))!;
    expect(first).toMatch(/made up/);
    expect(first).toMatch(/nothing to do with Patron/);
  });
  it.each(photoFiles())("%s is a small 256px square JPEG with a credit line", (src) => {
    const file = path.join(PUBLIC, src);
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.statSync(file).size).toBeLessThan(40_000);
    expect(jpegSize(fs.readFileSync(file))).toEqual({ width: 256, height: 256 });
    // Felix's photo is his own, so it has a note in the credits and no licence row.
    if (src === photoOf("stu_felix")) {
      expect(credits).toContain(`\`${path.basename(src)}\` is the photo of the one real student who supplied his own`);
      return;
    }
    const line = credits.split("\n").find((l) => l.startsWith(`| ${path.basename(src)} |`));
    expect(line).toBeDefined();
    expect(line).toMatch(/https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    expect(line).toMatch(/creativecommons\.org\/(licenses\/by(-sa)?\/|publicdomain\/)/);
  });
  it("has no file in the folder that isn't in the list", () => {
    const listed = new Set(photoFiles().map((s) => path.basename(s)));
    const onDisk = fs.readdirSync(path.join(PUBLIC, "people")).filter((f) => f !== "CREDITS.md");
    expect(onDisk.sort()).toEqual([...listed].sort());
  });
});
