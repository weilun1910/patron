import { NextResponse, type NextRequest } from "next/server";
import { isPrefetch } from "@/core/sample-copies";
import { openStartup } from "@/server/ownership";

/**
 * Opens a startup. With the owner check on, a sample startup (or someone else's copy of one) opens this browser's own
 * copy, made the first time (src/core/sample-copies.ts). `?role=<id>` lands on the copy's role with the same title.
 *
 * Links here are plain <a> tags, never next/link, so nothing prefetches this route. A request that still says it is
 * a prefetch gets nothing back, so no copy is made and no cookie is set until someone really opens the page.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const noStore = { "cache-control": "no-store" };
  if (isPrefetch(req.headers)) return new NextResponse(null, { status: 204, headers: noStore });
  const { id } = await params;
  const to = await openStartup(id, req.nextUrl.searchParams.get("role"));
  if (!to) return new NextResponse("No such startup.", { status: 404, headers: noStore });
  // A relative Location keeps the browser on whatever host it used.
  return new NextResponse(null, { status: 303, headers: { location: to, ...noStore } });
}
