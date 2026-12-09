/**
 * The two GitHub routes (src/app/api/github/*): Connect GitHub sends the student to install Patron's GitHub App, and
 * the callback proves the install is theirs and stores it. The logic is in src/profile/private-repos.ts; this file
 * adds the cookie and the owner checks, which need a request.
 */
import "server-only";
import { cookies } from "next/headers";
import { NotOwnerError, requireStudentEdit } from "./ownership";
import {
  CONNECT_COOKIE,
  callbackStep,
  CONNECT_TTL_MS,
  finishConnect,
  newConnectTicket,
  privateReposState,
  readConnectTicket,
  signConnectTicket,
  type ConnectProblem,
} from "@/profile/private-repos";
import { authorizeUrl, installUrl } from "@/ingest/github-app";

const STUDENT_ID = /^stu_[a-zA-Z0-9_-]{1,60}$/;

function back(request: Request, studentId: string, github: string, extra: Record<string, string> = {}): Response {
  const to = new URL(`/student/${studentId}`, request.url);
  to.searchParams.set("github", github);
  for (const [k, v] of Object.entries(extra)) to.searchParams.set(k, v);
  return Response.redirect(to, 303);
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/api/github",
});

/** GET /api/github/connect?student=<id>&consent=1 */
export async function connectRoute(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const studentId = url.searchParams.get("student") ?? "";
  if (!STUDENT_ID.test(studentId)) return new Response("Open your profile first.", { status: 400 });
  try {
    await requireStudentEdit(studentId);
  } catch (e) {
    if (e instanceof NotOwnerError) return back(request, studentId, "not_owner");
    throw e;
  }
  const state = privateReposState();
  if (!state.on) return back(request, studentId, "off");
  if (url.searchParams.get("consent") !== "1") return back(request, studentId, "consent");
  const ticket = newConnectTicket(studentId);
  (await cookies()).set(CONNECT_COOKIE, signConnectTicket(state.cfg, ticket), { ...cookieOptions(), maxAge: CONNECT_TTL_MS / 1000 });
  return Response.redirect(installUrl(state.cfg, ticket.nonce), 303);
}

function expiredPage(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Patron</title></head><body style="font-family: system-ui, sans-serif; max-width: 34rem; margin: 4rem auto; padding: 0 1.25rem; line-height: 1.5; color: #1c1b19"><p>That took a little too long, so Patron couldn't finish connecting. Go back to your profile and press Connect GitHub to try again.</p><p><a href="/">Back to Patron</a></p></body></html>`;
  return new Response(html, { status: 400, headers: { "content-type": "text/html; charset=utf-8" } });
}

/** GET /api/github/callback?code=&installation_id=&setup_action=&state= */
export async function callbackRoute(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const state = privateReposState();
  if (!state.on) return expiredPage();
  const jar = await cookies();
  const ticket = readConnectTicket(state.cfg, jar.get(CONNECT_COOKIE)?.value);
  if (!ticket || !STUDENT_ID.test(ticket.studentId)) return expiredPage();
  const studentId = ticket.studentId;
  const done = (problem: ConnectProblem | "connected", extra: Record<string, string> = {}) => {
    jar.delete({ name: CONNECT_COOKIE, path: "/api/github" });
    return back(request, studentId, problem, extra);
  };
  try {
    await requireStudentEdit(studentId);
  } catch (e) {
    if (e instanceof NotOwnerError) return done("mismatch");
    throw e;
  }
  const step = callbackStep(
    { error: url.searchParams.get("error"), setupAction: url.searchParams.get("setup_action"), code: url.searchParams.get("code"), installationId: url.searchParams.get("installation_id"), state: url.searchParams.get("state") },
    ticket,
  );
  if (step.kind === "stop") return done(step.problem);
  if (step.kind === "authorize") return Response.redirect(authorizeUrl(state.cfg, ticket.nonce), 303);
  const r = await finishConnect(state.cfg, { studentId, code: step.code, installationId: step.installationId, consentedAt: new Date(ticket.consentedAt) });
  if (r.ok) return done("connected");
  return done(r.problem, r.installationId ? { installation: r.installationId } : {});
}
