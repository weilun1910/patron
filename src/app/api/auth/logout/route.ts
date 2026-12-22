import { NextResponse } from "next/server";
import { PILOT_COOKIE } from "@/core/pilot-auth";
import { endPilotSession, authOriginMessage, sameOrigin } from "@/server/pilot-auth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(authOriginMessage(), { status: 403 });
  await endPilotSession();
  const response = new NextResponse(null, { status: 303, headers: { location: "/" } });
  response.cookies.set(PILOT_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
