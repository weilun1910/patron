import { NextResponse, type NextRequest } from "next/server";
import { SITE_PASS_COOKIE, passTokenMatches, sitePasscode } from "@/core/site-pass";

/**
 * The team passcode (src/core/site-pass.ts). With PATRON_SITE_PASSCODE unset, every request goes straight through.
 * With it set, a visitor without the passcode cookie is sent to /enter, and API calls and server actions get a 401.
 * Server actions also check for themselves (guard in src/app/server-actions.ts), in case a matcher change skips one.
 */
export function proxy(request: NextRequest) {
  const passcode = sitePasscode();
  if (!passcode) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  if (pathname === "/enter" || pathname === "/api/enter") return NextResponse.next();
  if (passTokenMatches(request.cookies.get(SITE_PASS_COOKIE)?.value, passcode)) return NextResponse.next();

  const page = request.method === "GET" && !pathname.startsWith("/api/") && !request.headers.has("next-action");
  if (!page) return NextResponse.json({ error: "Type the team passcode first." }, { status: 401 });
  const to = request.nextUrl.clone();
  to.pathname = "/enter";
  to.search = "";
  if (pathname !== "/") to.searchParams.set("next", pathname + search);
  return NextResponse.redirect(to);
}

export const config = {
  // Everything except the built files and the icons, which hold nothing private.
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|apple-icon\\.png).*)"],
};
