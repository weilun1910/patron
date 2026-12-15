import { photoForRequest } from "@/server/student-details";
import { pilotSession } from "@/server/pilot-auth";

/**
 * A student's uploaded photo, by its random file name (src/core/photo-keys.ts). The file name never comes from the
 * student id, and it only appears on pages that already show the student's name. Even so, the route checks who is
 * asking before it sends a byte: only someone who may see the name gets the photo (mayServePhoto in
 * src/core/student-details.ts). Everyone else, like a missing file, gets the same plain 404, so a refusal says
 * nothing about whether the photo exists.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  if (!(await pilotSession())) return gone();
  const photo = await photoForRequest(String(key ?? ""));
  if (!photo) return gone();
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": photo.type,
      "Content-Length": String(photo.bytes.length),
      // Only this browser may keep it, and not for long: removing or changing the photo makes a new file name anyway.
      "Cache-Control": "private, max-age=600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function gone() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });
}
