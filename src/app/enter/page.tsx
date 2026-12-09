import { redirect } from "next/navigation";
import { PasscodePage } from "@/components/kit/gate";
import { safeNext, sitePasscode } from "@/core/site-pass";
import { sitePassed } from "@/server/site-pass";

/** The team passcode page (src/core/site-pass.ts). A plain form, so it works before any script loads. */
export default async function EnterPage({ searchParams }: { searchParams: Promise<{ next?: string; wrong?: string }> }) {
  const { next: rawNext, wrong } = await searchParams;
  const next = safeNext(rawNext);
  if (!sitePasscode() || (await sitePassed())) redirect(next);
  return (
    <PasscodePage
      title="Patron is open to our team for now"
      lead="Type the passcode you were sent with the link. Your browser remembers it for 90 days."
      note="It's a student project, not a real hiring service. The sample startups are real companies that aren't involved."
      action="/api/enter"
      next={next}
      wrong={wrong ? "That passcode isn't right. Check it with whoever sent you the link." : null}
      submit="Open Patron"
    />
  );
}
