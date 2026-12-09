/**
 * Starts the local Postgres server (embedded-postgres, data in data/pg, port 5433) and stays up.
 * Safe to call twice: if something already answers on the port, it says so and exits 0.
 *
 *   npm run db            (foreground; Ctrl-C stops Postgres)
 *   nohup npm run db &    (background)
 */
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "postgres";

const PORT = 5433;
const USER = "patron";
const PASSWORD = "patron";
const DATABASES = ["patron", "patron_test"];
const dataDir = path.resolve(process.cwd(), "data/pg");

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ port, host: "127.0.0.1" });
    s.once("connect", () => {
      s.end();
      resolve(true);
    });
    s.once("error", () => resolve(false));
    s.setTimeout(1500, () => {
      s.destroy();
      resolve(false);
    });
  });
}

async function ensureDatabases() {
  const sql = postgres({ host: "127.0.0.1", port: PORT, user: USER, password: PASSWORD, database: "postgres", max: 1, onnotice: () => {} });
  try {
    for (const name of DATABASES) {
      const rows = await sql`select 1 from pg_database where datname = ${name}`;
      if (rows.length === 0) {
        await sql.unsafe(`create database "${name}"`);
        console.log(`[db] created database ${name}`);
      }
    }
  } finally {
    await sql.end();
  }
}

async function main() {
  if (await portOpen(PORT)) {
    console.log(`[db] Postgres already running on ${PORT}.`);
    await ensureDatabases();
    process.exit(0);
  }

  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: true,
    onLog: () => {},
    onError: (m: unknown) => {
      const s = String(m ?? "");
      if (s.trim()) console.error("[pg]", s.trim());
    },
  });

  const initialised = fs.existsSync(path.join(dataDir, "PG_VERSION"));
  if (!initialised) {
    console.log("[db] initialising cluster in data/pg");
    await pg.initialise();
  }
  // A crash can leave a stale pid file behind; Postgres refuses to start if it points at a live
  // unrelated process. Remove it only when nothing is listening (checked above).
  const pidFile = path.join(dataDir, "postmaster.pid");
  if (fs.existsSync(pidFile)) {
    const pid = Number(fs.readFileSync(pidFile, "utf8").split("\n")[0]);
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = true;
    } catch {}
    if (!alive) fs.rmSync(pidFile);
  }

  await pg.start();
  await ensureDatabases();
  console.log(`[db] Postgres up on 127.0.0.1:${PORT} (data/pg). DATABASE_URL=postgres://${USER}:****@127.0.0.1:${PORT}/patron`);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log("[db] stopping Postgres");
    try {
      await pg.stop();
    } catch {}
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  setInterval(() => {}, 1 << 30);
}

main().catch((e) => {
  console.error("[db] failed:", e);
  process.exit(1);
});
