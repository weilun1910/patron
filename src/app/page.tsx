import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-xl flex-col justify-center px-6 pb-20 pt-10">
      <div className="mb-8 text-center">
        <h1 className="font-serif text-5xl text-ink sm:text-6xl">Patron</h1>
        <p className="mt-3 text-lead text-ink-2">Choose how you want to sign in.</p>
      </div>
      <nav aria-label="Sign in by role" className="grid gap-3">
        {([ ["Students", "/login/students"], ["Startups", "/login/startups"], ["Yale career office", "/login/ocs"] ] as const).map(([label, href]) => (
          <Link key={href} href={href} className="rounded-full bg-ink px-6 py-4 text-center text-heading font-semibold text-on-ink transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
            {label}
          </Link>
        ))}
      </nav>
      <div className="mt-5 flex flex-col items-center gap-4">
        <Link href="/demo" className="rounded-full border border-line px-5 py-2 text-small font-medium text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
          Demo
        </Link>
        <Link href="/privacy" className="text-small text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">How Patron handles your data</Link>
      </div>
    </main>
  );
}
