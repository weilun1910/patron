import "server-only";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db, ready } from "@/db/client";
import { pilotChallenges, pilotSessions, pilotPasswords, pilotLoginLimits, pilotStartupAccounts, startups, students } from "@/db/schema";
import { hashPassword, validPassword, verifyPassword } from "@/core/passwords";
import { captureDevMessage, localInboxEnabled, removeDevMessage } from "@/server/dev-inbox";
import { gmailConfigured, sendGmail } from "@/server/gmail-send";
import { appOrigin, emailForRole, isStartupTestEmail, LINK_MINUTES, newToken, PILOT_COOKIE, pilotRole, roleAllowed, SESSION_SECONDS, tokenHash, validToken, type PilotRole } from "@/core/pilot-auth";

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
  // A consumer mailbox cannot establish a company domain. The test account owns only its mapped workspace.
  if (isStartupTestEmail(email)) {
    const [row] = await reader.select({ id: startups.id, removedAt: startups.removedAt }).from(pilotStartupAccounts)
      .innerJoin(startups, eq(startups.id, pilotStartupAccounts.startupId))
      .where(and(eq(pilotStartupAccounts.email, email), eq(startups.isSample, false),
        isNull(startups.sampleOf))).limit(1);
    if (row?.removedAt) throw new Error("Your startup workspace needs help from the pilot administrator.");
    return row?.id ?? null;
  }
  const domain = email.split("@")[1];
  const rows = await reader.select({ id: startups.id, removedAt: startups.removedAt }).from(startups)
    .where(and(sql`lower(${startups.domain}) = ${domain}`, eq(startups.isSample, false),
      isNull(startups.sampleOf)))
    .orderBy(asc(sql`${startups.removedAt} is not null`)).limit(2);
  // Prefer a single active workspace. A removed domain alone must never trigger new setup.
  if (rows[0]?.removedAt || (rows[1] && !rows[1].removedAt)) throw new Error("Your startup workspace needs help from the pilot administrator.");
  return rows[0]?.id ?? null;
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

export function authOriginMessage(): string {
  const origin = appOrigin();
  return origin ? `Open ${origin} in your browser and try again.` : "Ask the pilot administrator for the correct Patron address.";
}

export function dashboardPath(session: Pick<PilotSession, "role" | "subjectId">): string {
  if (session.role === "students") return session.subjectId ? `/student/${session.subjectId}` : "/student/new";
  if (session.role === "startups") return session.subjectId ? `/startup/${session.subjectId}` : "/startup/new";
  return "/ocs";
}

/** Only the delivery mode is safe to pass to the sign-in form. */
function linkDelivery(host: string | null) {
  if (!appOrigin()) return "unavailable";
  if (localInboxEnabled(host)) return "local";
  const configured = process.env.PATRON_EMAIL_PROVIDER === "gmail"
    ? gmailConfigured()
    : !!(process.env.RESEND_API_KEY?.trim() && process.env.PATRON_AUTH_FROM?.trim());
  return configured ? "email" : "unavailable";
}

export async function pilotLinkDelivery() {
  return linkDelivery((await headers()).get("host"));
}

export async function requestPilotLink(emailInput: unknown, roleInput: unknown, host: string | null = null): Promise<{ status: number; message: string }> {
  const role = pilotRole(roleInput);
  if (!role) return { status: 400, message: "Choose a valid sign-in role." };
  const email = emailForRole(role, emailInput);
  if (!email) return { status: 400, message: role === "startups" ? "Use your company email address." : "Use a valid @yale.edu email address." };
  if (!roleAllowed(role, email)) return { status: 403, message: "This email is not approved for this role. Contact the pilot administrator." };
  const origin = appOrigin();
  const key = process.env.RESEND_API_KEY;
  const from = process.env.PATRON_AUTH_FROM;
  const delivery = linkDelivery(host);
  const useGmail = process.env.PATRON_EMAIL_PROVIDER === "gmail";
  if (!origin || delivery === "unavailable") return { status: 503, message: "Email sign-in is not configured yet. Contact the pilot administrator." };
  try { await subjectFor(role, email); }
  catch { return { status: 403, message: "Contact the pilot administrator for help with this account." }; }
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
    if (delivery === "local") {
      await captureDevMessage(email, role, token);
      return { status: 200, message: "Verification link captured in the local inbox. It expires in 15 minutes." };
    }
    const subject = "Your Patron sign-in link";
    const text = `Open this link to sign in to Patron as ${role}. It expires in ${LINK_MINUTES} minutes.\n\n${origin}/login/verify#${token}\n\nIf you did not request it, ignore this email.`;
    if (useGmail) {
      await sendGmail(email, subject, text);
      return { status: 200, message: "Check your inbox for a sign-in link. It expires in 15 minutes." };
    }
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new Error("Email delivery failed");
  } catch {
    await db.delete(pilotChallenges).where(eq(pilotChallenges.tokenHash, hash));
    return { status: 503, message: "Patron couldn’t send the link. Please try again later." };
  }
  return { status: 200, message: "Check your inbox for a sign-in link. It expires in 15 minutes." };
}

async function activeChallenge(token: unknown) {
  if (!validToken(token)) return null;
  await ready();
  const hash = tokenHash(token);
  const [challenge] = await db.select().from(pilotChallenges).where(eq(pilotChallenges.tokenHash, hash)).limit(1);
  const role = pilotRole(challenge?.role);
  if (!challenge || !role || !roleAllowed(role, challenge.email) || challenge.usedAt || challenge.expiresAt <= new Date()) return null;
  return { hash, role, email: challenge.email };
}

/** Let the inbox owner see the reset option before consuming the email link. */
export async function pilotResetEmail(token: unknown): Promise<string | null> {
  const account = await activeChallenge(token);
  if (!account || account.role === "ocs" || !await hasPilotPassword(account)) return null;
  return account.email;
}

export async function consumePilotLink(token: unknown, reset?: { password: string }): Promise<{ token: string; path: string } | null> {
  const account = await activeChallenge(token);
  if (!account || (reset && (account.role === "ocs" || !validPassword(reset.password)))) return null;
  const { hash, role, email } = account;
  let subjectId: string | null;
  try { subjectId = await subjectFor(role, email); } catch { return null; }
  const sessionToken = newToken();
  const consumed = await db.transaction(async (tx) => {
    // Serialize sign-ins and resets for this account, including two different outstanding links.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`patron-account:${role}:${email}`}))`);
    if (reset && !(await tx.select({ email: pilotPasswords.email }).from(pilotPasswords)
      .where(and(eq(pilotPasswords.email, email), eq(pilotPasswords.role, role))).limit(1)).length) return false;
    const rows = await tx.update(pilotChallenges).set({ usedAt: new Date() })
      .where(and(eq(pilotChallenges.tokenHash, hash), isNull(pilotChallenges.usedAt), gt(pilotChallenges.expiresAt, new Date())))
      .returning({ hash: pilotChallenges.tokenHash });
    if (!rows.length) return false;
    if (reset) {
      await tx.update(pilotPasswords).set({ passwordHash: await hashPassword(reset.password) })
        .where(and(eq(pilotPasswords.email, email), eq(pilotPasswords.role, role)));
      await tx.delete(pilotSessions).where(and(eq(pilotSessions.email, email), eq(pilotSessions.role, role)));
      await tx.update(pilotChallenges).set({ usedAt: new Date() })
        .where(and(eq(pilotChallenges.email, email), eq(pilotChallenges.role, role), isNull(pilotChallenges.usedAt)));
    }
    await tx.insert(pilotSessions).values({ tokenHash: tokenHash(sessionToken), email, role, expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000) });
    return true;
  });
  if (!consumed) return null;
  const origin = appOrigin();
  if (origin && localInboxEnabled(new URL(origin).host)) await removeDevMessage(hash);
  const setup = !reset && role !== "ocs" && !await hasPilotPassword(account);
  return { token: sessionToken, path: setup ? "/account/password" : dashboardPath({ role, subjectId }) };
}

export async function hasPilotPassword({ email, role }: Pick<PilotSession, "email" | "role">): Promise<boolean> {
  const [row] = await db.select({ email: pilotPasswords.email }).from(pilotPasswords)
    .where(and(eq(pilotPasswords.email, email), eq(pilotPasswords.role, role))).limit(1);
  return !!row;
}

export async function endPilotSession(): Promise<void> {
  const token = (await cookies()).get(PILOT_COOKIE)?.value;
  if (validToken(token)) await db.delete(pilotSessions).where(eq(pilotSessions.tokenHash, tokenHash(token)));
}

/** Serialize first-time workspace creation for the verified account. */
export async function createPilotWorkspace<T extends { id: string }>(role: "students" | "startups", create: (email: string, writer: Pick<typeof db, "insert">) => Promise<T>): Promise<T | { id: string }> {
  const session = await actionRole(role);
  return db.transaction(async (tx) => {
    const workspaceKey = role === "startups" && !isStartupTestEmail(session.email) ? session.email.split("@")[1] : session.email;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`patron-workspace:${role}:${workspaceKey}`}))`);
    const existing = await subjectFor(role, session.email, tx);
    if (existing) return { id: existing };
    const created = await create(session.email, tx);
    if (role === "startups" && isStartupTestEmail(session.email)) {
      await tx.insert(pilotStartupAccounts).values({ email: session.email, startupId: created.id });
    }
    return created;
  });
}

/** A verified inbox can set its first password. Existing passwords cannot be overwritten here. */
export async function setPilotPassword(session: PilotSession, password: unknown): Promise<string> {
  if (session.role === "ocs" || !roleAllowed(session.role, session.email) || !validPassword(password)) {
    throw new Error("Use a password between 12 and 128 characters.");
  }
  const passwordHash = await hashPassword(password);
  const rows = await db.insert(pilotPasswords).values({ email: session.email, role: session.role, passwordHash })
    .onConflictDoNothing().returning({ email: pilotPasswords.email });
  if (!rows.length) throw new Error("You already have a password. Reload this page to open your workspace.");
  return dashboardPath(session);
}

/** Limit password attempts across processes before doing expensive password work. */
async function allowPasswordAttempt(email: string): Promise<boolean> {
  const keys = [`email:${tokenHash(email)}`, "global"];
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('patron-password-attempts'))`);
    const now = new Date();
    for (const key of keys) {
      const [row] = await tx.select().from(pilotLoginLimits).where(eq(pilotLoginLimits.key, key)).limit(1);
      const expired = !row || now.getTime() - row.windowStart.getTime() >= 15 * 60_000;
      if (!expired && row.count >= (key === "global" ? 500 : 10)) return false;
      await tx.insert(pilotLoginLimits).values({ key, count: expired ? 1 : row.count + 1, windowStart: expired ? now : row.windowStart })
        .onConflictDoUpdate({ target: pilotLoginLimits.key, set: { count: expired ? 1 : row.count + 1, windowStart: expired ? now : row.windowStart } });
    }
    return true;
  });
}

export async function passwordSignIn(roleInput: unknown, emailInput: unknown, password: unknown): Promise<{ token: string; path: string } | null> {
  const role = pilotRole(roleInput);
  if (!role || role === "ocs") return null;
  const email = emailForRole(role, emailInput);
  if (!email || !roleAllowed(role, email) || !validPassword(password)) return null;
  await ready();
  if (!await allowPasswordAttempt(email)) return null;
  const [row] = await db.select().from(pilotPasswords).where(and(eq(pilotPasswords.email, email), eq(pilotPasswords.role, role))).limit(1);
  // Run the same derivation for an unknown account to avoid exposing registration by timing.
  const dummy = `scrypt-v1:${"0".repeat(32)}:${"0".repeat(128)}`;
  if (!await verifyPassword(password, row?.passwordHash ?? dummy) || !row) return null;
  const subjectId = await subjectFor(role, email);
  const token = newToken();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`patron-account:${role}:${email}`}))`);
    // The password could have changed while the derivation was running.
    const [current] = await tx.select({ hash: pilotPasswords.passwordHash }).from(pilotPasswords)
      .where(and(eq(pilotPasswords.email, email), eq(pilotPasswords.role, role))).limit(1);
    if (current?.hash !== row.passwordHash) return null;
    await tx.insert(pilotSessions).values({ tokenHash: tokenHash(token), email, role, expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000) });
    return { token, path: dashboardPath({ role, subjectId }) };
  });
}
