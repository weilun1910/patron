import Link from "next/link";
import { IconArrowRight, IconBuilding, IconLandmark, IconPerson } from "@/components/icons";

const roles = [
  { label: "Students", href: "/login/students", Icon: IconPerson },
  { label: "Startups", href: "/login/startups", Icon: IconBuilding },
  { label: "OCS", href: "/login/ocs", Icon: IconLandmark },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-xl flex-col justify-center px-6 pb-20 pt-10">
      <div className="mb-8 text-center">
        <h1 className="font-serif text-5xl text-ink sm:text-6xl">Patron</h1>
        <p className="mt-3 text-lead text-ink-2">Choose how you want to sign in.</p>
      </div>
      <nav aria-label="Sign in by role" className="grid gap-3">
        {roles.map(({ label, href, Icon }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-center gap-4 rounded-card bg-raised px-6 py-4 text-heading font-semibold text-ink shadow-raise transition-colors hover:bg-copper-soft/50 hover:ring-1 hover:ring-copper/50 focus-visible:bg-copper-soft/50 focus-visible:rounded-card! motion-reduce:transition-none"
          >
            <Icon className="size-6 text-copper" />
            {label}
            <IconArrowRight className="ml-auto size-5 text-ink-4 group-hover:text-copper group-focus-visible:text-ember" />
          </Link>
        ))}
      </nav>
      <div className="mt-5 flex flex-col items-center gap-4">
        <Link href="/demo" className="rounded-full border border-line px-5 py-2 text-small font-medium text-ink-2 hover:border-ember hover:text-ember focus-visible:rounded-full!">
          Demo
        </Link>
        <Link href="/privacy" className="text-small text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">How Patron handles your data</Link>
      </div>
    </main>
  );
}
