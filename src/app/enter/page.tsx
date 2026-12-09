import { redirect } from "next/navigation";
import { Field, Page, Title, buttonClass, inputClass } from "@/components/ui";
import { safeNext, sitePasscode } from "@/core/site-pass";
import { sitePassed } from "@/server/site-pass";

/** The team passcode page (src/core/site-pass.ts). A plain form, so it works before any script loads. */
export default async function EnterPage({ searchParams }: { searchParams: Promise<{ next?: string; wrong?: string }> }) {
  const { next: rawNext, wrong } = await searchParams;
  const next = safeNext(rawNext);
  if (!sitePasscode() || (await sitePassed())) redirect(next);
  return (
    <Page narrow>
      <Title>Patron is open to our team for now</Title>
      <p className="mt-1.5 text-ink-2">Type the passcode you were sent with the link. Your browser remembers it for 90 days.</p>
      <p className="mt-1.5 text-small text-ink-3">It&apos;s a student project, not a real hiring service. The sample startups are real companies that aren&apos;t involved.</p>
      <form method="post" action="/api/enter" className="mt-6 max-w-[360px] space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Passcode">
          <input type="password" name="passcode" required autoFocus autoComplete="current-password" className={`${inputClass} h-10`} />
        </Field>
        {wrong ? <p className="text-small text-rust">That passcode isn&apos;t right. Check it with whoever sent you the link.</p> : null}
        <button type="submit" className={buttonClass("primary", "md")}>
          Open Patron
        </button>
      </form>
    </Page>
  );
}
