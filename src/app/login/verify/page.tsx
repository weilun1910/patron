import Link from "next/link";
import { VerifyPilotLink } from "@/components/pilot-login";

export default function VerifyPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-lg flex-col justify-center px-6 pb-16 pt-8">
      <h1 className="font-serif text-display text-ink">Confirm sign-in</h1>
      <p className="mb-7 mt-2 text-body text-ink-2">You can use this link once within 15 minutes. If you’re new to Patron, you’ll finish setting up your account next.</p>
      <VerifyPilotLink />
      <Link href="/" className="mt-6 self-start text-small text-ember hover:underline">Back to home</Link>
    </main>
  );
}
