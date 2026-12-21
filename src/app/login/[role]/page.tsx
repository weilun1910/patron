import Link from "next/link";
import { notFound } from "next/navigation";
import { pilotRole } from "@/core/pilot-auth";
import { PilotLogin } from "@/components/pilot-login";

const labels = { students: "Students", startups: "Startups", ocs: "OCS" };

export default async function LoginPage({ params }: { params: Promise<{ role: string }> }) {
  const role = pilotRole((await params).role);
  if (!role) notFound();
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-lg flex-col justify-center px-6 pb-16 pt-8">
      <Link href="/" className="mb-6 self-start text-small text-ink-2 hover:underline">Back to home</Link>
      <h1 className="font-serif text-display text-ink">{labels[role]} sign-in</h1>
      <p className="mb-7 mt-2 text-body text-ink-2">{role === "startups" ? "Sign in with your company email and password." : role === "ocs" ? "Use your approved Yale email to receive a secure sign-in link." : "Sign in with your Yale email and password."}</p>
      <PilotLogin role={role} />
      {role === "students" && <p className="mt-5 text-small text-ink-2">New to Patron? <Link href="/signup/students" className="font-medium text-ink underline">Sign up as a student</Link></p>}
      {role === "startups" && <p className="mt-5 text-small text-ink-2">New to Patron? <Link href="/signup/startups" className="font-medium text-ink underline">Sign up your startup</Link></p>}
    </main>
  );
}
