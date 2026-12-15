import { requestPilotLink, sameOrigin } from "@/server/pilot-auth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ message: "Invalid request." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = await requestPilotLink(body?.email, body?.role).catch(() => ({ status: 503, message: "Sign-in is temporarily unavailable. Try again later." }));
  return Response.json({ message: result.message }, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
