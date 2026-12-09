/** npm run db:push   Applies src/db/schema to DATABASE_URL. Safe to run more than once. */
import "../src/core/env";
import { pushSchemaNow } from "../src/db/push";

pushSchemaNow()
  .then(({ output }) => {
    const lines = output.split("\n").filter((l) => l.trim() && !l.includes("Pulling schema"));
    console.log(lines.slice(-6).join("\n"));
    process.exit(0);
  })
  .catch((e) => {
    console.error("[db:push] failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
