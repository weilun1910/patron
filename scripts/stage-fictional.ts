/** Stage fictional fixture sources locally. Publishing requires a successful profile build. */
import "../src/core/env";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, ready, closeDb } from "../src/db/client";
import { students, sources } from "../src/db/schema";
import { StudentPreferences } from "../src/core/types";
import { id } from "../src/core/ids";
import { parseSamplePack, packToArtifact } from "../src/ingest/samplePack";
import { storeArtifact } from "../src/profile/build";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the intended local database.");
  await ready();
  const root = path.resolve("fixtures/students");
  let staged = 0;
  for (const dir of await fs.readdir(root)) {
    const file = path.join(root, dir, "student.json");
    const raw = await fs.readFile(file, "utf8").catch(() => null);
    if (!raw) continue;
    const f = JSON.parse(raw);
    if (f.isSample !== true || !/^[a-z0-9-]+$/.test(f.id) || f.id !== dir) continue;
    if (await fs.access(path.join(root, dir, "private", "identity.json")).then(() => true, () => false)) continue;
    const studentId = `stu_${f.id}`;
    const [existing] = await db.select({ id: students.id }).from(students).where(eq(students.id, studentId)).limit(1);
    if (existing) continue;
    await db.transaction(async (tx) => {
      await tx.insert(students).values({ id: studentId, name: f.name, email: f.email, classYear: f.classYear, major: f.major,
        isSample: true, published: false, preferences: StudentPreferences.parse(f.preferences ?? {}) });
      for (const source of f.sources as Array<{ kind: string; label: string; locator: string; access?: string }>) {
        if (source.kind !== "sample_pack") continue;
        const absolute = path.resolve(root, dir, source.locator);
        if (!absolute.startsWith(path.join(root, dir) + path.sep)) throw new Error("Invalid fixture path.");
        const locator = path.relative(process.cwd(), absolute).split(path.sep).join("/");
        const sourceId = id("src");
        await tx.insert(sources).values({ id: sourceId, studentId, kind: source.kind, label: source.label, locator,
          access: source.access === "private" ? "private" : "public", status: "pending" });
        // Private samples stay as references until the normal build handles their review rules.
        if (source.access !== "private") {
          const parsed = parseSamplePack(await fs.readFile(absolute, "utf8"));
          const artifact = packToArtifact(parsed, path.basename(absolute));
          if (artifact.meta.private !== true) await storeArtifact(studentId, sourceId, artifact, tx);
        }
      }
    });
    staged++;
  }
  console.log(`Staged ${staged} fictional profiles. Run seed:fictional with Gemini configured to build and publish them.`);
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; })
  .finally(closeDb);
