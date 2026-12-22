import Link from "next/link";
import { pilotLinkDelivery } from "@/server/pilot-auth";
import { PilotLogin } from "@/components/pilot-login";

export default async function StartupSignupPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-lg flex-col justify-center px-6 pb-16 pt-8">
      <Link href="/login/startups" className="mb-6 self-start text-small text-ink-2 hover:underline">Back to startup sign-in</Link>
      <h1 className="font-serif text-display text-ink">Sign up your startup</h1>
      <p className="mb-7 mt-2 text-body text-ink-2">Verify your company email, then set a password. Anyone who verifies an address at the same company domain can join your workspace.</p>
      <PilotLogin role="startups" mode="signup" delivery={await pilotLinkDelivery()} />
      <p className="mt-5 text-small text-ink-2">Already have a workspace? <Link href="/login/startups" className="font-medium text-ink underline">Sign in</Link></p>
    </main>
  );
}
