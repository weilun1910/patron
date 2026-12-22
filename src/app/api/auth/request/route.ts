import { requestPilotLink, authOriginMessage, sameOrigin } from "@/server/pilot-auth";
import { localInboxEnabled } from "@/server/dev-inbox";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ message: authOriginMessage() }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = await requestPilotLink(body?.email, body?.role, request.headers.get("host")).catch(() => ({ status: 503, message: "Sign-in is temporarily unavailable. Try again later." }));
  return Response.json({ message: result.message, localInbox: result.status === 200 && localInboxEnabled(request.headers.get("host")) }, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
