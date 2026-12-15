import { NextResponse, type NextRequest } from "next/server";
import { PILOT_COOKIE } from "@/core/pilot-auth";

// This is only an early redirect. Pages, actions and data routes verify the session on the server.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (["/admin", "/api/admin", "/claim", "/enter", "/api/enter", "/api/directory"].some((p) => path === p || path.startsWith(`${p}/`))) {
    return new NextResponse("Not found", { status: 404 });
  }
  const role = path === "/student" || path.startsWith("/student/") ? "students" : path === "/startup" || path.startsWith("/startup/") ? "startups" : path === "/ocs" ? "ocs" : null;
  if (role && !request.cookies.has(PILOT_COOKIE) && request.method === "GET") {
    return NextResponse.redirect(new URL(`/login/${role}`, request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png).*)"] };
