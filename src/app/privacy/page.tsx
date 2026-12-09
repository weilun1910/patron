import type { Metadata } from "next";
import { Heading, Page, Title } from "@/components/ui";
import { privateReposState } from "@/ingest/github-app";

export const metadata: Metadata = { title: "How Patron handles your data" };
export const dynamic = "force-dynamic";

/**
 * How Patron handles a student's data. Google's Gemini API terms ask an app that uses the API for a privacy policy,
 * and the private repo opt-in links here. The contact email comes from PATRON_PRIVACY_EMAIL; until it's set, the
 * page says so plainly instead of naming an address. The paragraph about where text goes only promises Google's
 * paid terms when PATRON_GEMINI_BILLED=1 says the key is on a paid account.
 */
export default function PrivacyPage() {
  const email = process.env.PATRON_PRIVACY_EMAIL?.trim() || null;
  const billed = process.env.PATRON_GEMINI_BILLED === "1";
  const privateOn = privateReposState().on;
  return (
    <Page narrow>
      <div className="max-w-[640px]">
        <Title>How Patron handles your data</Title>
        <div className="mt-6 space-y-6 leading-[1.6] text-ink-2">
          <Section title="What Patron reads">
            Patron only reads the sources you add. That can be a public repo, a link, a PDF, a note you write yourself{privateOn ? ", or a private repo you pick on GitHub" : ""}. Before any model sees the text, Patron takes out emails, phone numbers and street addresses.
          </Section>
          {privateOn ? (
            <Section title="Private repos">
              You choose them on GitHub, and Patron can only read the ones you pick. It reads the README, your own commits and a few key files, skips files that hold keys, passwords or data, and takes out anything that still looks like a key, a password or a server&apos;s address. It pulls out general skills and ways of working, and you check every line before it goes into your profile. Patron keeps the short quote behind each line and doesn&apos;t keep a copy of your code.
            </Section>
          ) : null}
          <Section title="Where your text goes">
            {billed ? (
              <>
                Patron uses Google&apos;s Gemini API on a paid account to read your work. Google doesn&apos;t use that text to train its models. It keeps it for up to 55 days to check for misuse, and authorized Google staff can read anything its systems flag.
              </>
            ) : (
              <>
                Patron uses Google&apos;s Gemini API to read your work. This copy of Patron isn&apos;t marked as being on a paid account, so Google&apos;s terms for unpaid use apply, and those let Google use the text to improve its products.
              </>
            )}{" "}
            Patron&apos;s database and site run on Neon and Vercel in the United States.
          </Section>
          <Section title="What founders see">
            Before you say yes to an intro, a founder sees your work described without your name, your school email or anything that would identify you. After you say yes, they see your name, your Yale email and your full profile.
            {privateOn ? " From a private repo, a founder only ever sees the general line and a label saying it came from a private repo. They never see the code, a quote, a file name, the repo's name or a link." : ""}
          </Section>
          <Section title="Taking things back">
            You can remove any source, and Patron deletes everything it found in it.
            {privateOn ? " Disconnecting GitHub removes all your private repos and uninstalls Patron from your GitHub account. You can also remove Patron on GitHub under Settings, then Applications." : ""} You can withdraw from any startup in one click.
          </Section>
          <Section title="Who runs Patron">
            Patron is a class project at Yale, built for ENAS 3110 in fall 2026.{" "}
            {email ? (
              <>
                Questions go to{" "}
                <a href={`mailto:${email}`} className="font-medium text-ink underline decoration-line underline-offset-2">
                  {email}
                </a>
                .
              </>
            ) : (
              <>
                The contact email for questions isn&apos;t set up yet.
                {process.env.NODE_ENV !== "production" ? <span className="mt-2 block font-mono text-label text-ink-3">Set PATRON_PRIVACY_EMAIL to show it here.</span> : null}
              </>
            )}
          </Section>
        </div>
      </div>
    </Page>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <Heading>{title}</Heading>
      <p className="mt-1.5">{children}</p>
    </section>
  );
}
