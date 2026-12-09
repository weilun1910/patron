/**
 * One run, after `npm run db:push` adds learning_notes: copies every shortlist "not a fit" reason that a search used
 * before notes existed into a note, word for word. No model call. Searches read notes only now, so without this those
 * reasons would stop reaching the judge.
 *
 *   npm run convert:feedback            copy them (safe to run again: a reason already copied is skipped)
 *   npm run convert:feedback -- --dry   only say what it would copy
 *
 * Each copy keeps the reason's role, requirement and time, so a role's next search reads the same lines in the same
 * order as before, and the judge's cached answers still apply. Its source is { kind: "converted", id: <feedback id> },
 * so the founder sees it on the "What Patron learned" page and can edit it or switch it off like any other note.
 */
import "../src/core/env";
import { and, eq, inArray } from "drizzle-orm";
import type { RoleSpec } from "../src/core/types";
import { db, ready } from "../src/db/client";
import { founderFeedback, learningNotes, roles } from "../src/db/schema/matching";

async function main() {
  await ready();
  const dry = process.argv.includes("--dry");
  const fb = await db
    .select()
    .from(founderFeedback)
    .where(and(eq(founderFeedback.verdict, "not_a_fit"), eq(founderFeedback.usedInMatching, true)));
  if (!fb.length) {
    console.log("No shortlist reasons were used in matching, so there is nothing to copy.");
    process.exit(0);
  }
  // A reason saved since notes exist already made its own note; copying it again would say it twice.
  const learned = new Set(
    (await db.select({ sources: learningNotes.sources }).from(learningNotes)).flatMap((n) => (n.sources ?? []).filter((x) => x.kind === "feedback").map((x) => x.id)),
  );
  const roleRows = await db.select().from(roles).where(inArray(roles.id, [...new Set(fb.map((f) => f.roleId))]));
  const byId = new Map(roleRows.map((r) => [r.id, r]));
  let copied = 0;
  let skipped = 0;
  for (const f of fb) {
    const role = byId.get(f.roleId);
    const text = (f.workCriterion || f.reason).trim();
    if (!role || !text || learned.has(f.id)) {
      skipped++;
      continue;
    }
    const req = f.requirementId ? (role.spec as RoleSpec).requirements.find((q) => q.id === f.requirementId) : undefined;
    const row = {
      id: `note_conv_${f.id}`,
      startupId: role.startupId,
      roleId: role.id,
      requirementId: req?.id ?? null,
      requirementText: req?.text ?? null,
      kind: "reading",
      direction: "stricter",
      text,
      appliesTo: "",
      suggestion: null,
      status: "on",
      sources: [{ kind: "converted" as const, id: f.id }],
      createdAt: f.createdAt,
      updatedAt: f.createdAt,
    };
    if (dry) {
      console.log(`would copy ${f.id} (role ${role.id}${req ? `, ${req.id}` : ""})`);
      copied++;
      continue;
    }
    const done = await db.insert(learningNotes).values(row).onConflictDoNothing().returning({ id: learningNotes.id });
    if (done.length) copied++;
    else skipped++;
  }
  console.log(`${dry ? "Would copy" : "Copied"} ${copied} reason${copied === 1 ? "" : "s"} into notes; ${skipped} skipped (already a note, or its role was deleted).`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
