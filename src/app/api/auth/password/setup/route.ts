import { authOriginMessage, pilotSession, sameOrigin, setPilotPassword } from "@/server/pilot-auth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ message: authOriginMessage() }, { status: 403 });
  const session = await pilotSession();
  if (!session) return Response.json({ message: "Verify your email first." }, { status: 401 });
  const body = await request.json().catch(() => null);
  try {
    const path = await setPilotPassword(session, body?.password);
    return Response.json({ path }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "Unable to set password." }, { status: 400 });
  }
}
