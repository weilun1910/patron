import Link from "next/link";
import { IconArrowRight, IconChecklist, IconCoin, IconLink, IconLock, IconPeople, IconQuote } from "@/components/icons";
import { LandingCard } from "@/components/landing-card";
import { Page } from "@/components/ui";

export default function Home() {
  return (
    <Page>
      <section className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-12 pb-6 pt-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div>
          <h1 className="font-serif text-display text-ink">Get hired for the work you&apos;ve already done.</h1>
          <p className="mt-5 max-w-[52ch] text-heading font-normal leading-relaxed text-ink-2">
            Patron matches Yale juniors and seniors with small startups. It reads the work you&apos;ve already done and backs every claim about you with a quote from it. A founder reads what you did before they ever see your name.
          </p>
          <div className="mt-8 grid max-w-[560px] gap-3 sm:grid-cols-2">
            <Door href="/student" title="I'm a student" line="Link your work once. Decide who gets to meet you." />
            <Door href="/startup" title="I'm hiring" line="Paste a job post. See up to three students whose work fits the role." />
          </div>
          <Link href="/ocs" className="mt-5 inline-flex items-center gap-1 text-small font-medium text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">
            Yale career office dashboard
            <IconArrowRight className="size-3.5" />
          </Link>
        </div>
        <LandingCard />
      </section>

      <section className="mt-16 grid gap-x-16 gap-y-12 border-t border-hairline pt-12 lg:grid-cols-2">
        <div>
          <h2 className="text-heading font-semibold text-ink">For students</h2>
          <p className="mt-1 max-w-[46ch] text-ink-2">You don&apos;t tailor a resume or apply to anything. Founders see what you&apos;ve built and come to you.</p>
          <div className="mt-6 space-y-5">
            <Point icon={<IconLink className="size-4" />} title="Link where your work lives">
              That can be a repo, a portfolio, a paper or a product people use. You choose what Patron may read.
            </Point>
            <Point icon={<IconQuote className="size-4" />} title="See exactly what it found">
              Every skill traces back to a quote from your own work. Hide a project and it stops counting.
            </Point>
            <Point icon={<IconLock className="size-4" />} title="You say yes before anyone knows it's you">
              A startup sees an anonymous summary. Your name is shared only when you approve their intro.
            </Point>
          </div>
        </div>
        <div>
          <h2 className="text-heading font-semibold text-ink">For startups</h2>
          <p className="mt-1 max-w-[46ch] text-ink-2">You get a few people who have already done the work you need, with the evidence attached.</p>
          <div className="mt-6 space-y-5">
            <Point icon={<IconChecklist className="size-4" />} title="Say what the person should have done">
              Patron turns your job post into requirements you can edit. Each one is something a person&apos;s work can show.
            </Point>
            <Point icon={<IconPeople className="size-4" />} title="Get up to three people, with reasons">
              Each reason points at work Patron read, and if nobody clears the bar, it doesn&apos;t send anyone.
            </Point>
            <Point icon={<IconCoin className="size-4" />} title="Pay when you hire">
              Posting and intros are free. Patron charges $1,000 only when someone you met through it joins.
            </Point>
          </div>
        </div>
      </section>

      <p className="mt-16 border-t border-hairline pt-5 text-label text-ink-3">Patron is a proof of concept. Startups and roles marked Sample come from public job posts, and sample students are made up.</p>
    </Page>
  );
}

function Door({ href, title, line }: { href: string; title: string; line: string }) {
  return (
    <Link href={href} className="group rounded-card border border-line bg-raised p-4 transition-colors hover:border-ink">
      <span className="flex items-center justify-between gap-2">
        <span className="font-semibold text-ink">{title}</span>
        <IconArrowRight className="size-4 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ink" />
      </span>
      <span className="mt-1 block text-small text-ink-2">{line}</span>
    </Link>
  );
}

function Point({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-ink-2">{icon}</span>
      <div>
        <p className="font-medium text-ink">{title}</p>
        <p className="mt-0.5 max-w-[48ch] text-small text-ink-2">{children}</p>
      </div>
    </div>
  );
}
