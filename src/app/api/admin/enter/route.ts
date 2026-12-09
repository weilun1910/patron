import { NextResponse } from "next/server";
import { ADMIN_COOKIE, ADMIN_MAX_AGE, adminKey, adminKeyMatches, adminMode, adminNext, adminToken } from "@/core/admin-key";

/** A redirect to a path on whatever host the browser used. A relative Location keeps it on that host. */
function goTo(path: string) {
  return new NextResponse(null, { status: 303, headers: { location: path } });
}

/** The form on /admin/enter posts here. A right key sets the cookie and goes on; a wrong one goes back to the form. */
export async function POST(req: Request) {
  const mode = adminMode();
  if (mode === "off") return new NextResponse("Not found", { status: 404 });
  const form = await req.formData().catch(() => null);
  const next = adminNext(form?.get("next"));
  const key = adminKey();
  if (mode === "open" || !key) return goTo(next);
  if (!adminKeyMatches(form?.get("passcode"), key)) {
    // A pause makes guessing slow.
    await new Promise((r) => setTimeout(r, 1000));
    return goTo("/admin/enter?wrong=1");
  }
  const res = goTo(next);
  res.cookies.set(ADMIN_COOKIE, adminToken(key), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.VERCEL === "1",
    // The whole site, because the admin can open a workspace outside /admin.
    path: "/",
    maxAge: ADMIN_MAX_AGE,
  });
  return res;
}
