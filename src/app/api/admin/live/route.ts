import { NextResponse } from "next/server";
import { isAdmin } from "@/server/admin-access";
import { recentRuns } from "@/server/recorder";

export const dynamic = "force-dynamic";

/**
 * The admin page's list of recent runs, running ones first. Admin only, like every admin route: without the admin
 * grant it is not found. A run's recording holds evidence for people who never made a shortlist.
 */
export async function GET() {
  if (!(await isAdmin())) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ runs: await recentRuns(24) }, { headers: { "cache-control": "no-store" } });
}
