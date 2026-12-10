"use client";

/**
 * Checks that the founder works at the startup: their email domain has to match the startup's. It is the first panel
 * on an unverified startup's home, above the roles.
 */
import { useState } from "react";
import { verifyStartupAction } from "@/app/actions";
import { Panel } from "../kit/tool";
import { Button, TextInput } from "../ui";
import { ErrorNote, useAct } from "../ui-client";

export function VerifyCard({ startupId, name, domain }: { startupId: string; name: string; domain: string }) {
  const [act, busy, error] = useAct();
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return setReason("That doesn't look like an email address.");
    setReason(null);
    act(
      () => verifyStartupAction(startupId, value),
      (res) => {
        if (!res.ok) setReason(res.reason ?? "That email didn't match. Try your work address.");
      },
    );
  };

  return (
    <Panel i={0} title={`Check that you work at ${name}`} hint={`Students only see requests from verified startups. Use your email at ${domain} and Patron checks the domain matches.`}>
      <form onSubmit={submit} noValidate className="max-w-[520px]">
        <div className="flex gap-2">
          <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={`you@${domain}`} aria-label="Work email" className="min-w-0" />
          <Button type="submit" variant="primary" disabled={busy || !email.trim()} className="h-10">
            {busy ? "Checking" : "Verify my email"}
          </Button>
        </div>
        <ErrorNote>{reason ?? error}</ErrorNote>
        <p className="mt-3 text-label text-ink-3">No email is sent in this build, so any address at {domain} works.</p>
      </form>
    </Panel>
  );
}
