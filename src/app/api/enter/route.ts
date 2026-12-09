import { NextResponse } from "next/server";
import { SITE_PASS_COOKIE, SITE_PASS_MAX_AGE, passToken, passcodeMatches, safeNext, sitePasscode } from "@/core/site-pass";

/** A redirect to a path on whatever host the browser used. A relative Location keeps it on that host. */
function goTo(path: string) {
  return new NextResponse(null, { status: 303, headers: { location: path } });
}

/** The form on /enter posts here. A right passcode sets the cookie and goes on; a wrong one goes back to the form. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const next = safeNext(form?.get("next"));
  const passcode = sitePasscode();
  if (!passcode) return goTo(next);
  if (!passcodeMatches(form?.get("passcode"), passcode)) {
    // A pause makes guessing slow.
    await new Promise((r) => setTimeout(r, 1000));
    const back = new URLSearchParams();
    if (next !== "/") back.set("next", next);
    back.set("wrong", "1");
    return goTo(`/enter?${back}`);
  }
  const res = goTo(next);
  res.cookies.set(SITE_PASS_COOKIE, passToken(passcode), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.VERCEL === "1",
    path: "/",
    maxAge: SITE_PASS_MAX_AGE,
  });
  return res;
}
