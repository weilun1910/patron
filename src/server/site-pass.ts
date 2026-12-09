import "server-only";
import { cookies } from "next/headers";
import { SITE_PASS_COOKIE, passTokenMatches, sitePasscode } from "@/core/site-pass";

/** True when there is no team passcode, or this browser has typed it. Reads no cookie when there is none. */
export async function sitePassed(): Promise<boolean> {
  const passcode = sitePasscode();
  if (!passcode) return true;
  return passTokenMatches((await cookies()).get(SITE_PASS_COOKIE)?.value, passcode);
}
