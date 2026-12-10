"use client";

/** The form a founder fills in once to put their startup on Patron. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Stage } from "@/core/types";
import { createStartupAction } from "@/app/actions";
import { Raised } from "../kit";
import { Button, Field, TextInput } from "../ui";
import { ErrorNote, Segmented, useAct } from "../ui-client";

const STAGES: Array<{ value: Stage; label: string }> = [
  { value: "pre_seed", label: "Pre-seed" },
  { value: "seed", label: "Seed" },
  { value: "series_a", label: "Series A" },
  { value: "series_b", label: "Series B" },
  { value: "growth", label: "Growth" },
];

/** "https://www.acme.com/about" or "you@acme.com" or "acme.com" -> "acme.com" */
function cleanDomain(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (s.includes("@")) s = s.split("@").pop() ?? "";
  s = s.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  return s.split(/[/?#:]/)[0] ?? "";
}

function cleanWebsite(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const url = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(url);
    return u.host.includes(".") ? u.toString().replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

export function AddStartupForm() {
  const router = useRouter();
  const [act, busy, error] = useAct();
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [domain, setDomain] = useState("");
  const [oneLiner, setOneLiner] = useState("");
  const [stage, setStage] = useState<Stage>("seed");
  const [headcount, setHeadcount] = useState("");
  const [industry, setIndustry] = useState("");
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [leaving, setLeaving] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const d = cleanDomain(domain);
    const site = cleanWebsite(website);
    const count = headcount.trim() ? Number(headcount) : null;
    if (!name.trim()) next.name = "Add your company's name.";
    if (website.trim() && !site) next.website = "That doesn't look like a website.";
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) next.domain = "Write the part after the @ in your work email, like acme.com.";
    if (oneLiner.trim().length < 8) next.oneLiner = "Say what you do in a few words.";
    if (count !== null && (!Number.isInteger(count) || count < 1 || count > 100000)) next.headcount = "Use a whole number, like 12.";
    if (!industry.trim()) next.industry = "Add an industry, like fintech or dev tools.";
    setProblems(next);
    if (Object.keys(next).length) return;
    act(
      () => createStartupAction({ name: name.trim(), domain: d, oneLiner: oneLiner.trim(), stage, headcount: count, industry: industry.trim(), website: site ?? undefined }),
      (startup) => {
        setLeaving(true);
        router.push(`/startup/${startup.id}`);
      },
    );
  };

  const problem = (key: string) => (problems[key] ? <p className="mt-1 text-label text-rust">{problems[key]}</p> : null);

  return (
    <form onSubmit={submit} noValidate>
      <Raised className="space-y-4 px-5 py-5 sm:px-6 sm:py-6">
        <Field label="Company name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Ledgerline" autoFocus aria-invalid={!!problems.name} />
          {problem("name")}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Website" hint="Optional">
            <TextInput
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              onBlur={() => {
                if (!domain.trim() && cleanWebsite(website)) setDomain(cleanDomain(website));
              }}
              placeholder="ledgerline.com"
              inputMode="url"
              aria-invalid={!!problems.website}
            />
            {problem("website")}
          </Field>
          <Field label="Work email domain" hint="Used to check you work there">
            <TextInput value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="ledgerline.com" aria-invalid={!!problems.domain} />
            {problem("domain")}
          </Field>
        </div>
        <Field label="What you do, in one line">
          <TextInput value={oneLiner} onChange={(e) => setOneLiner(e.target.value)} maxLength={140} placeholder="Bookkeeping software for small restaurants" aria-invalid={!!problems.oneLiner} />
          {problem("oneLiner")}
        </Field>
        <div>
          <p className="text-small font-medium text-ink">Stage</p>
          <div className="-mx-1 mt-0.5 overflow-x-auto p-1">
            <Segmented label="Stage" value={stage} onChange={setStage} options={STAGES} />
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-[160px_1fr]">
          <Field label="Headcount" hint="Optional">
            <TextInput value={headcount} onChange={(e) => setHeadcount(e.target.value.replace(/[^\d]/g, ""))} placeholder="12" inputMode="numeric" aria-invalid={!!problems.headcount} />
            {problem("headcount")}
          </Field>
          <Field label="Industry">
            <TextInput value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Fintech" aria-invalid={!!problems.industry} />
            {problem("industry")}
          </Field>
        </div>
      </Raised>
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button type="submit" variant="primary" size="lg" disabled={busy || leaving}>
          {busy || leaving ? "Adding" : "Add startup"}
        </Button>
        <p className="text-small text-ink-3">Posting is free. Patron charges $1,000 only when you hire someone you met here.</p>
      </div>
    </form>
  );
}
