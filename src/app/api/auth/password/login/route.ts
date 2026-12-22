import { NextResponse } from "next/server";
import { appOrigin, PILOT_COOKIE, SESSION_SECONDS } from "@/core/pilot-auth";
import { passwordSignIn, authOriginMessage, sameOrigin } from "@/server/pilot-auth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ message: authOriginMessage() }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = await passwordSignIn(body?.role, body?.email, body?.password).catch(() => null);
  if (!result) return Response.json({ message: "Check your email and password and try again." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const response = NextResponse.json({ path: result.path }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(PILOT_COOKIE, result.token, { httpOnly: true, sameSite: "lax", secure: appOrigin()?.startsWith("https:") ?? true, path: "/", maxAge: SESSION_SECONDS });
  return response;
}
