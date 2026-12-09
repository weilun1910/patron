"use client";

/** Checks that the founder works at the startup: their email domain has to match the startup's. */
import { useState } from "react";
import { IconMail } from "../icons";
import { verifyStartupAction } from "@/app/actions";
import { Button, Card, TextInput } from "../ui";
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
    <Card as="section" className="mt-8 flex flex-col gap-5 p-5 md:flex-row md:items-start md:justify-between">
      <div className="flex max-w-[460px] gap-3">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-ember-soft text-ember-ink">
          <IconMail className="size-4" />
        </span>
        <div>
          <p className="text-heading font-semibold text-ink">Check that you work at {name}</p>
          <p className="mt-0.5 text-small text-ink-2">Students only see requests from verified startups. Use your email at {domain} and Patron checks the domain matches. No email is sent in this build, so any address at {domain} works.</p>
        </div>
      </div>
      <form onSubmit={submit} noValidate className="w-full md:max-w-[380px]">
        <div className="flex gap-2">
          <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={`you@${domain}`} aria-label="Work email" className="min-w-0" />
          <Button type="submit" variant="primary" disabled={busy || !email.trim()} className="h-10">
            {busy ? "Checking" : "Verify my email"}
          </Button>
        </div>
        <ErrorNote>{reason ?? error}</ErrorNote>
      </form>
    </Card>
  );
}
