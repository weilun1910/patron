import type { Metadata } from "next";
import { Arrive, Opening, Rule, Section, SectionHeading, Seen } from "@/components/kit";
import { privateReposState } from "@/ingest/github-app";
import { ownerCheckOn } from "@/core/owner-keys";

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
  const shared = ownerCheckOn();
  return (
    <main>
      <Opening title="How Patron handles your data" />
      <Section>
        <div>
          <Part first title="What Patron reads">
            Patron only reads the sources you add. That can be a public repo, a link, a PDF, a note you write yourself{privateOn ? ", or a private repo you pick on GitHub" : ""}. Before any model sees the text, Patron takes out emails, phone numbers and street addresses.
          </Part>
          {privateOn ? (
            <Part title="Private repos">
              You choose them on GitHub, and Patron can only read the ones you pick. It reads the README, your own commits and a few key files, skips files that hold keys, passwords or data, and takes out anything that still looks like a key, a password or a server&apos;s address. It pulls out general skills and ways of working, and you check every line before it goes into your profile. Patron keeps the short quote behind each line and doesn&apos;t keep a copy of your code.
            </Part>
          ) : null}
          <Part title="Where your text goes">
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
          </Part>
          <Part title="What founders see">
            Before you say yes to an intro, a founder sees your work described without your name, your school email or anything that would identify you. After you say yes, they see your name, your Yale email and your full profile.
            {privateOn ? " From a private repo, a founder only ever sees the general line and a label saying it came from a private repo. They never see the code, a quote, a file name, the repo's name or a link." : ""}
          </Part>
          {shared ? (
            <Part title="What your team sees">
              This copy of Patron is a class project behind a team passcode, with no login. Anyone with the passcode can open the list of students and read the work on your profile, with your name on it. They can&apos;t change anything. They don&apos;t see your email, your preferences, your intros, work you hid, or anything from a private repo.
            </Part>
          ) : null}
          <Part title="Taking things back">
            You can remove any source, and Patron deletes everything it found in it.
            {privateOn ? " Disconnecting GitHub removes all your private repos and uninstalls Patron from your GitHub account. You can also remove Patron on GitHub under Settings, then Applications." : ""} You can withdraw from any startup in one click.
          </Part>
          <Part title="Who runs Patron">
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
          </Part>
        </div>
      </Section>
    </main>
  );
}

/**
 * One answer: the question it answers on the left in the serif, the answer beside it, and a hairline above. On a
 * phone the answer goes under its heading. Each one waits until it scrolls into view, so it arrives when it is read.
 */
function Part({ title, first, children }: { title: string; first?: boolean; children: React.ReactNode }) {
  return (
    <Seen as="section">
      {first ? null : <Rule />}
      <div className={`grid grid-cols-[minmax(0,1fr)] gap-y-4 lg:grid-cols-12 lg:items-baseline lg:gap-x-10 ${first ? "pb-10 lg:pb-14" : "py-10 lg:py-14"}`}>
        <SectionHeading className="lg:col-span-5">{title}</SectionHeading>
        <Arrive i={1} as="p" className="max-w-[62ch] text-lead text-ink-2 lg:col-span-7">
          {children}
        </Arrive>
      </div>
    </Seen>
  );
}
