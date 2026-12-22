import { redirect } from "next/navigation";
import { dashboardPath, hasPilotPassword, pilotSession } from "@/server/pilot-auth";
import { PasswordSetup } from "@/components/password-setup";

export default async function PasswordPage() {
  const session = await pilotSession();
  if (!session) redirect("/");
  if (session.role === "ocs" || await hasPilotPassword(session)) redirect(dashboardPath(session));
  return <main className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-lg flex-col justify-center px-6 pb-16 pt-8">
    <h1 className="font-serif text-display text-ink">Set your password</h1>
    <p className="mb-7 mt-2 text-body text-ink-2">Your email is verified. Set a password for {session.email} to sign in next time.</p>
    <PasswordSetup />
  </main>;
}
