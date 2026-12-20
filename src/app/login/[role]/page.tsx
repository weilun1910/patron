import Link from "next/link";
import { notFound } from "next/navigation";
import { pilotRole } from "@/core/pilot-auth";
import { PilotLogin } from "@/components/pilot-login";

const labels = { students: "Student", startups: "Startup", ocs: "Career office" };

export default async function LoginPage({ params }: { params: Promise<{ role: string }> }) {
  const role = pilotRole((await params).role);
  if (!role) notFound();
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-lg flex-col justify-center px-6 pb-16 pt-8">
      <Link href="/" className="mb-6 self-start text-small text-ink-2 hover:underline">Back to home</Link>
      <h1 className="font-serif text-display text-ink">{labels[role]} sign-in</h1>
      <div className="mb-7 mt-2 space-y-3 text-body text-ink-2">
        <p>{role === "startups" ? "For founders and hiring teams at tech startups. Use your company email to receive a secure sign-in link." : role === "ocs" ? "For staff at Yale's Office of Career Strategy (OCS). Use your approved Yale email to receive a secure sign-in link." : "Use your Yale email to receive a secure sign-in link."}</p>
        {role === "students" ? <p>Startups see your work without your name. You decide who learns who you are.</p> : null}
      </div>
      <PilotLogin role={role} />
      <Link href="/privacy" className="mt-6 self-start text-small text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">How Patron handles your data</Link>
    </main>
  );
}
