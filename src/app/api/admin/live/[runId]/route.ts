import { NextResponse } from "next/server";
import { isAdmin } from "@/server/admin-access";
import { recordRun } from "@/server/recorder";

export const dynamic = "force-dynamic";

/**
 * One run's recording, rebuilt from its rows on every request, so a run that is still going fills in as it goes.
 * Admin only: without the admin grant it is not found, the same as a run that doesn't exist.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  if (!(await isAdmin())) return new NextResponse("Not found", { status: 404 });
  const { runId } = await params;
  if (!/^[\w-]{1,80}$/.test(runId)) return new NextResponse("Not found", { status: 404 });
  const recording = await recordRun(runId);
  if (!recording) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json(recording, { headers: { "cache-control": "no-store" } });
}
