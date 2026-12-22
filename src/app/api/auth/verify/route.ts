import { NextResponse } from "next/server";
import { appOrigin, PILOT_COOKIE, SESSION_SECONDS } from "@/core/pilot-auth";
import { consumePilotLink, sameOrigin } from "@/server/pilot-auth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ message: "Invalid request." }, { status: 403 });
  const body = await request.json().catch(() => null);
  let result;
  try {
    result = await consumePilotLink(body?.token);
  } catch {
    return Response.json({ message: "Patron couldn’t verify your link. Try again later." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!result) return Response.json({ message: "This link is invalid, expired or already used. Request a new one." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const response = NextResponse.json({ path: result.path }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(PILOT_COOKIE, result.token, { httpOnly: true, sameSite: "lax", secure: appOrigin()?.startsWith("https:") ?? true, path: "/", maxAge: SESSION_SECONDS });
  return response;
}
