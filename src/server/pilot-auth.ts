import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db, ready } from "@/db/client";
import { pilotChallenges, pilotSessions, pilotStartupAccounts, startups, students } from "@/db/schema";
import { appOrigin, LINK_MINUTES, newToken, PILOT_COOKIE, pilotRole, roleAllowed, SESSION_SECONDS, startupInvite, tokenHash, validToken, yaleEmail, type PilotRole } from "@/core/pilot-auth";

export type PilotSession = { email: string; role: PilotRole; subjectId: string | null };

/** Resolve access from current server policy on every request, including after an invitation is removed. */
async function subjectFor(role: PilotRole, email: string, reader: Pick<typeof db, "select"> = db): Promise<string | null> {
  if (!roleAllowed(role, email)) throw new Error("This email is not invited for that role.");
  await ready();
  if (role === "ocs") return null;
  if (role === "students") {
    const rows = await reader.select({ id: students.id, removedAt: students.removedAt }).from(students)
      .where(and(sql`lower(${students.email}) = ${email}`, eq(students.isSample, false))).limit(2);
    if (rows.length > 1 || rows[0]?.removedAt) throw new Error("Your profile needs help from the pilot administrator.");
    return rows[0]?.id ?? null;
  }
  const invite = startupInvite(email);
  const [binding] = invite === "new" ? await reader.select().from(pilotStartupAccounts).where(eq(pilotStartupAccounts.email, email)).limit(1) : [];
  const id = invite === "new" ? binding?.startupId : invite;
  if (!id) return null;
  const [startup] = await reader.select({ id: startups.id }).from(startups)
    .where(and(eq(startups.id, id), eq(startups.isSample, false), isNull(startups.sampleOf), isNull(startups.removedAt))).limit(1);
  if (!startup) throw new Error("This startup invitation needs help from the pilot administrator.");
  return startup.id;
}

export async function pilotSession(): Promise<PilotSession | null> {
  const token = (await cookies()).get(PILOT_COOKIE)?.value;
  if (!validToken(token)) return null;
  try {
    await ready();
    const [row] = await db.select().from(pilotSessions)
      .where(and(eq(pilotSessions.tokenHash, tokenHash(token)), gt(pilotSessions.expiresAt, new Date()))).limit(1);
    const role = pilotRole(row?.role);
    if (!row || !role || !roleAllowed(role, row.email)) return null;
    return { email: row.email, role, subjectId: await subjectFor(role, row.email) };
  }
  catch { return null; }
}

export async function pageRole(role: PilotRole): Promise<PilotSession> {
  const session = await pilotSession();
  if (!session) redirect(`/login/${role}`);
  if (session.role !== role) notFound();
  return session;
}

export async function actionRole(role?: PilotRole): Promise<PilotSession> {
  const session = await pilotSession();
  if (!session || (role && session.role !== role)) throw new Error("Sign in with the correct role to continue.");
  return session;
}

export function sameOrigin(request: Request): boolean {
  const origin = appOrigin();
  return !!origin && request.headers.get("origin") === origin;
}

export function dashboardPath(session: Pick<PilotSession, "role" | "subjectId">): string {
  if (session.role === "students") return session.subjectId ? `/student/${session.subjectId}` : "/student/new";
  if (session.role === "startups") return session.subjectId ? `/startup/${session.subjectId}` : "/startup/new";
  return "/ocs";
}

export async function requestPilotLink(emailInput: unknown, roleInput: unknown): Promise<{ status: number; message: string }> {
  const email = yaleEmail(emailInput);
  const role = pilotRole(roleInput);
  if (!email) return { status: 400, message: "Use a valid @yale.edu email address." };
  if (!role || !roleAllowed(role, email)) return { status: 403, message: "This email is not invited for that role. Contact the pilot administrator." };
  const origin = appOrigin();
  const key = process.env.RESEND_API_KEY;
  const from = process.env.PATRON_AUTH_FROM;
  if (!origin || !key || !from) return { status: 503, message: "Email sign-in is not configured yet. Contact the pilot administrator." };
  try { await subjectFor(role, email); }
  catch { return { status: 403, message: "This invitation needs help from the pilot administrator." }; }
  const token = newToken();
  const hash = tokenHash(token);
  await ready();
  const allowed = await db.transaction(async (tx) => {
    // Serialize issuance across instances so concurrent requests share the same limits.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('patron-pilot-email'))`);
    const since = new Date(Date.now() - 15 * 60_000);
    const recent = await tx.select({ email: pilotChallenges.email, createdAt: pilotChallenges.createdAt }).from(pilotChallenges)
      .where(gt(pilotChallenges.createdAt, since));
    const mine = recent.filter((r) => r.email === email);
    if (recent.length >= 100 || mine.length >= 5 || mine.some((r) => r.createdAt.getTime() > Date.now() - 60_000)) return false;
    await tx.insert(pilotChallenges).values({ tokenHash: hash, email, role, expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000) });
    return true;
  });
  if (!allowed) return { status: 429, message: "Please wait a minute before requesting another link." };
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], subject: "Your Patron sign-in link", text: `Open this link to sign in to Patron as ${role}. It expires in ${LINK_MINUTES} minutes.\n\n${origin}/login/verify#${token}\n\nIf you did not request it, ignore this email.` }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new Error("Email delivery failed");
  } catch {
    await db.delete(pilotChallenges).where(eq(pilotChallenges.tokenHash, hash));
    return { status: 503, message: "Patron couldn't send the link. Please try again later." };
  }
  return { status: 200, message: "Check your Yale inbox for a sign-in link. It expires in 15 minutes." };
}

export async function consumePilotLink(token: unknown): Promise<{ token: string; path: string } | null> {
  if (!validToken(token)) return null;
  await ready();
  const hash = tokenHash(token);
  const [challenge] = await db.select().from(pilotChallenges).where(eq(pilotChallenges.tokenHash, hash)).limit(1);
  const role = pilotRole(challenge?.role);
  if (!challenge || !role || !roleAllowed(role, challenge.email) || challenge.usedAt || challenge.expiresAt <= new Date()) return null;
  let subjectId: string | null;
  try { subjectId = await subjectFor(role, challenge.email); } catch { return null; }
  const sessionToken = newToken();
  const consumed = await db.transaction(async (tx) => {
    const rows = await tx.update(pilotChallenges).set({ usedAt: new Date() })
      .where(and(eq(pilotChallenges.tokenHash, hash), isNull(pilotChallenges.usedAt), gt(pilotChallenges.expiresAt, new Date())))
      .returning({ hash: pilotChallenges.tokenHash });
    if (!rows.length) return false;
    await tx.insert(pilotSessions).values({ tokenHash: tokenHash(sessionToken), email: challenge.email, role, expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000) });
    return true;
  });
  return consumed ? { token: sessionToken, path: dashboardPath({ role, subjectId }) } : null;
}

export async function endPilotSession(): Promise<void> {
  const token = (await cookies()).get(PILOT_COOKIE)?.value;
  if (validToken(token)) await db.delete(pilotSessions).where(eq(pilotSessions.tokenHash, tokenHash(token)));
}

/** Serialize first-time workspace creation for the verified account. */
export async function createPilotWorkspace<T extends { id: string }>(role: "students" | "startups", create: (email: string, writer: Pick<typeof db, "insert">) => Promise<T>): Promise<T | { id: string }> {
  const session = await actionRole(role);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`patron-workspace:${role}:${session.email}`}))`);
    const existing = await subjectFor(role, session.email, tx);
    if (existing) return { id: existing };
    const created = await create(session.email, tx);
    if (role === "startups") {
      if (startupInvite(session.email) !== "new") throw new Error("This invitation cannot create a startup.");
      await tx.insert(pilotStartupAccounts).values({ email: session.email, startupId: created.id });
    }
    return created;
  });
}
