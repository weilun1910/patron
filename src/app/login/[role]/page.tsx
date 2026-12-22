import Link from "next/link";
import { notFound } from "next/navigation";
import { pilotRole } from "@/core/pilot-auth";
import { pilotLinkDelivery } from "@/server/pilot-auth";
import { PilotLogin } from "@/components/pilot-login";

const labels = { students: "Student", startups: "Startup", ocs: "OCS" };

export default async function LoginPage({ params, searchParams }: { params: Promise<{ role: string }>; searchParams: Promise<{ method?: string }> }) {
  const role = pilotRole((await params).role);
  if (!role) notFound();
  const delivery = await pilotLinkDelivery();
  const useLink = (await searchParams).method === "link" && delivery !== "unavailable";
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-lg flex-col justify-center px-6 pb-16 pt-8">
      <Link href="/" className="mb-6 self-start text-small text-ember hover:underline">Back to home</Link>
      <h1 className="font-serif text-display text-ink">{labels[role]} sign-in</h1>
      <div className="mb-7 mt-2 space-y-3 text-body text-ink-2">
        <p>{role === "startups" ? "Use your company email to open your startup’s workspace." : role === "ocs" ? "Use the Yale email approved for OCS." : "Sign in with your Yale email."}</p>
        {role === "students" && <p>Startups see your anonymous work, and you decide who accesses your name.</p>}
      </div>
      <PilotLogin key={`${role}-${useLink}`} role={role} delivery={delivery} useLink={useLink} />
      {role === "students" && <p className="mt-5 text-small text-ink-2">New to Patron? <Link href="/signup/students" className="font-medium text-ink underline">Sign up as a student</Link></p>}
      {role === "startups" && <p className="mt-5 text-small text-ink-2">New to Patron? <Link href="/signup/startups" className="font-medium text-ink underline">Sign up your startup</Link></p>}
      <Link href="/privacy" className="mt-6 self-start text-small text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">How Patron handles your data</Link>
    </main>
  );
}
