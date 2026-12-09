/**
 * Loads .env.local for plain Node processes (scripts, tests). Next.js loads it on its own.
 * Import this first in any script: `import "@/core/env";` or a relative path.
 */
import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";

const g = globalThis as unknown as { __patronEnvLoaded?: boolean };
if (!g.__patronEnvLoaded) {
  g.__patronEnvLoaded = true;
  for (const f of [".env.local", ".env"]) {
    const p = path.resolve(/* turbopackIgnore: true */ process.cwd(), f);
    if (fs.existsSync(p)) config({ path: p, quiet: true });
  }
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}. Add it to .env.local (see .env.example).`);
  return v;
}
