"use client";

/** The form a founder fills in once to put their startup on Patron. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createStartupAction } from "@/app/actions";
import { BLANK_STARTUP, checkStartup, type StartupProblems } from "@/core/startup-form";
import { Raised } from "../kit";
import { IconVerified } from "../icons";
import { Button, Field } from "../ui";
import { ErrorNote, useAct } from "../ui-client";
import { StartupFields } from "./startup-fields";

/** "https://www.acme.com/about" or "you@acme.com" or "acme.com" -> "acme.com" */
function cleanDomain(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (s.includes("@")) s = s.split("@").pop() ?? "";
  s = s.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  return s.split(/[/?#:]/)[0] ?? "";
}

export function AddStartupForm({ verifiedDomain }: { verifiedDomain: string }) {
  const router = useRouter();
  const [act, busy, error] = useAct();
  const [form, setForm] = useState(BLANK_STARTUP);
  const [problems, setProblems] = useState<StartupProblems>({});
  const [domainProblem, setDomainProblem] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const domain = cleanDomain(verifiedDomain);
    const checked = checkStartup(form);
    const badDomain = !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain);
    setProblems(checked.problems);
    setDomainProblem(badDomain ? "Write the part after the @ in your work email, like acme.com." : null);
    if (badDomain || !checked.details) return;
    const { website, ...details } = checked.details;
    act(
      () => createStartupAction({ ...details, domain, website: website ?? undefined }),
      (startup) => {
        setLeaving(true);
        router.push(`/startup/${startup.id}`);
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate>
      <Raised className="px-5 py-5 sm:px-6 sm:py-6">
        <StartupFields
          autoFocus
          value={form}
          problems={problems}
          onChange={(patch) => setForm((now) => ({ ...now, ...patch }))}
          domain={
            <Field label="Work email domain" hint="From your verified company email">
              <div className="flex min-h-10 items-center gap-2 rounded-control border border-hairline bg-sunken px-3 text-small text-ink-2">
                <IconVerified className="size-4 shrink-0 text-moss" />
                <span className="wrap-anywhere">{verifiedDomain}</span>
              </div>
              {domainProblem ? <p className="mt-1 text-label text-rust">{domainProblem}</p> : null}
            </Field>
          }
        />
      </Raised>
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button type="submit" variant="primary" size="lg" disabled={busy || leaving}>
          {busy || leaving ? "Adding" : "Add startup"}
        </Button>
      </div>
    </form>
  );
}
