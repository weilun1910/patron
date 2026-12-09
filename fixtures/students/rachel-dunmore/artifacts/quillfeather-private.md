---
kind: repo
title: quillfeather
url: null
trust: verified
private: true
meta: { "languages": { "TypeScript": 88, "PLpgSQL": 9, "Shell": 3 }, "studentCommits": 87, "totalCommits": 87, "commitShare": 1.0, "contributors": 1, "filesRead": ["README.md", "package.json", "src/db/migrate.ts", "src/reminders/queue.ts", "test/integration/checkout.test.ts"], "identifying": ["Quillfeather", "Marlowe Street Books", "qf-staging.internal"] }
---

# Private repository quillfeather
Languages: TypeScript 88%, PLpgSQL 9%, Shell 3%
Created 2026-01-14, last pushed 2026-11-20.
Contributors: 1. The student wrote all 87 commits.

## README.md
# Quillfeather

Quillfeather is a book club scheduler I'm building on my own. Members vote on the next book, sign up for a night, and reserve a copy from the store that hosts the club. Marlowe Street Books has been letting me try it with their Thursday club since September, which is why I keep the repo private for now.

The staging copy runs at qf-staging.internal and resets every night.

### How it's built

- A Node API in TypeScript with Fastify, and a Postgres database.
- Every table that holds member data has row-level security on, keyed on the club id, so one club can never read another club's members.
- Migrations are plain SQL files run in order by a small script, and every migration has a matching down step that CI runs too.
- Reminder emails go through a job queue in Postgres (a table plus SELECT ... FOR UPDATE SKIP LOCKED). A failed send retries three times with backoff, then lands on a dead letter table that I check each morning.
- Reservations use a transaction with a unique index on (copy_id, night_id), so two members can't reserve the same copy for the same night even if they press the button at the same moment.

### Tests

The integration tests start a throwaway Postgres in Docker, run every migration up and down, and then drive the API over HTTP. They cover voting, sign-ups, reservations and the reminder queue, including the double-reservation race (two requests fired at once, exactly one wins). They run on every push in GitHub Actions and take about 90 seconds.

I also have a load script that fires 500 reservations in a minute at the staging copy. The first run found a missing index on reservations by night, which took the slowest request from 1.8 seconds to 40 ms.

### What's next

Waitlists for popular books, and moving reminders to a proper scheduled job instead of a cron line.

## Commits by the student (most recent first)
- Add load script and index reservations by night
- Retry reminder sends with backoff and a dead letter table
- Run every migration down in CI as well as up
- Fix double reservation race with a unique index
- Turn on row level security for members and sign-ups
- Integration tests against a throwaway Postgres in Docker
- Voting on the next book
- First API routes and schema

## File tree (14 files)
README.md
package.json
tsconfig.json
src/server.ts
src/db/migrate.ts
src/db/migrations/001_init.sql
src/db/migrations/002_rls.sql
src/db/migrations/003_reservations.sql
src/reminders/queue.ts
src/routes/votes.ts
src/routes/reservations.ts
test/integration/checkout.test.ts
test/integration/reminders.test.ts
scripts/load.sh

## package.json
{"name":"quillfeather","private":true,"scripts":{"test":"vitest run","migrate":"tsx src/db/migrate.ts"},"dependencies":{"fastify":"^5","pg":"^8"},"devDependencies":{"vitest":"^3","testcontainers":"^11"}}

## src/reminders/queue.ts
// Takes up to 20 due reminders that no other worker holds, sends them, and records the result.
// A failed send is retried with backoff (1, 5, then 25 minutes). After the third failure it moves
// to reminder_dead_letters with the last error, so nothing is lost silently.
export async function runReminderBatch(db: Db, send: SendFn) {
  const due = await db.query(
    "select * from reminders where due_at <= now() and attempts < 3 order by due_at limit 20 for update skip locked",
  );
  for (const r of due.rows) {
    try {
      await send(r);
      await db.query("update reminders set sent_at = now() where id = $1", [r.id]);
    } catch (e) {
      await retryOrBury(db, r, e);
    }
  }
}

## test/integration/checkout.test.ts
// Two members press Reserve for the same copy and night at the same moment. Exactly one wins,
// the other gets a 409, and the database holds one reservation.
it("lets only one of two simultaneous reservations through", async () => {
  const [a, b] = await Promise.all([reserve(memberA, copy, night), reserve(memberB, copy, night)]);
  expect([a.status, b.status].sort()).toEqual([201, 409]);
  expect(await countReservations(copy, night)).toBe(1);
});
