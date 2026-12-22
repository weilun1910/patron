import Link from "next/link";
import { demoEntry } from "@/components/demo-entry";
import { IconArrowRight, IconBuilding, IconLandmark, IconPerson, IconPlay } from "@/components/icons";
import { LinkButton } from "@/components/ui";

const roles = [
  { label: "Students", href: "/login/students", Icon: IconPerson },
  { label: "Startups", href: "/login/startups", Icon: IconBuilding },
  { label: "OCS", href: "/login/ocs", Icon: IconLandmark },
];

const demoLinks = [
  { label: "Try student setup", href: demoEntry.studentSetup },
  { label: "Open Maya’s sample profile", href: demoEntry.work },
  { label: "Try startup setup", href: demoEntry.startupSetup },
  { label: "Open the sample shortlist", href: demoEntry.shortlist },
  { label: "See the OCS dashboard", href: demoEntry.ocs },
];

export default function Home() {
  return (
    <main className="mx-auto grid min-h-[calc(100svh-4rem)] max-w-lg content-center items-center gap-7 px-5 py-8 sm:px-6 sm:py-14 md:max-w-5xl md:grid-cols-2 md:gap-12 lg:gap-20">
      <section>
        <h1 className="font-serif text-chapter text-ink sm:text-display">Sign in to Patron</h1>
        <p className="mt-2 text-body text-ink-2 sm:text-lead">Patron matches Yale students with early-stage tech startups based on the work they’ve already done.</p>
        <nav aria-label="Sign in by role" className="mt-5 grid gap-3 sm:mt-7">
          {roles.map(({ label, href, Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex items-center gap-4 rounded-card bg-raised px-5 py-3.5 text-heading font-semibold text-ink shadow-raise transition-colors hover:bg-copper-soft/50 hover:ring-1 hover:ring-copper/50 focus-visible:bg-copper-soft/50 focus-visible:rounded-card! motion-reduce:transition-none sm:px-6 sm:py-4"
            >
              <Icon className="size-5 text-copper sm:size-6" />
              {label}
              <IconArrowRight className="ml-auto size-5 text-ink-4 group-hover:text-copper group-focus-visible:text-ember" />
            </Link>
          ))}
        </nav>
        <Link href="/privacy" className="mt-5 inline-block text-small text-ink-3 underline decoration-line underline-offset-4 hover:text-ink">How Patron handles your data</Link>
      </section>
      <section aria-labelledby="demo-title" className="night rounded-card bg-night p-5 sm:p-8 lg:p-10">
        <h2 id="demo-title" className="font-serif text-title sm:text-chapter">Try the demo</h2>
        <p className="mt-2 max-w-[39ch] text-pretty text-ink-2">Follow Maya from her first project to an intro with a startup. You don’t need an account.</p>
        <LinkButton href={demoEntry.walkthrough} variant="primary" size="lg" className="mt-5">
          <IconPlay className="size-4" />
          Full walkthrough
        </LinkButton>
        <nav aria-label="Explore the demo" className="mt-6 divide-y divide-hairline border-t border-hairline">
          {demoLinks.map(({ label, href }) => (
            <Link key={href} href={href} className="group flex min-h-11 items-center justify-between gap-2 py-2 text-body font-medium text-ink hover:text-copper focus-visible:text-copper">
              {label}
              <IconArrowRight className="size-4 text-ember group-hover:text-copper" />
            </Link>
          ))}
        </nav>
      </section>
    </main>
  );
}
