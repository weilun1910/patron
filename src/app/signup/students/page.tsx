import Link from "next/link";
import { pilotLinkDelivery } from "@/server/pilot-auth";
import { PilotLogin } from "@/components/pilot-login";

export default async function StudentSignupPage() {
  return <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-lg flex-col justify-center px-6 pb-16 pt-8">
    <Link href="/login/students" className="mb-6 self-start text-small text-ink-2 hover:underline">Back to student sign-in</Link>
    <h1 className="font-serif text-display text-ink">Sign up as a student</h1>
    <p className="mb-7 mt-2 text-body text-ink-2">Verify your Yale email, then set a password and add your work.</p>
    <PilotLogin role="students" mode="signup" delivery={await pilotLinkDelivery()} />
    <p className="mt-5 text-small text-ink-2">Already have a profile? <Link href="/login/students" className="font-medium text-ink underline">Sign in</Link></p>
  </main>;
}
