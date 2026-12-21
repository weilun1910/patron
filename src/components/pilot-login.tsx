"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PilotRole } from "@/core/pilot-auth";
import { SAMPLE_EMAILS, sampleLoginRole } from "@/core/patron-sample";
import { Button, Field, TextInput } from "@/components/ui";

export function PilotLogin({ role, mode = "signin" }: { role: PilotRole; mode?: "signin" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [localInbox, setLocalInbox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [passwordMode, setPasswordMode] = useState(mode === "signin" && role !== "ocs");
  const [password, setPassword] = useState("");
  const sample = sampleLoginRole(email);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sample) {
      if (sample !== role) {
        setSent(false);
        setMessage("This sample belongs to a different role. Use the sample shown below.");
        return;
      }
      router.push(`/sample/${role}`);
      return;
    }
    setBusy(true);
    setLocalInbox(false);
    setMessage("");
    setSent(false);
    try {
      const res = await fetch(passwordMode ? "/api/auth/password/login" : "/api/auth/request", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, role, ...(passwordMode ? { password } : {}) }),
      });
      const data = await res.json();
      if (passwordMode && res.ok && typeof data.path === "string" && /^\/(student|startup|ocs)(\/|$)/.test(data.path)) {
        window.location.assign(data.path);
        return;
      }
      setMessage(data.message || "Sign-in is temporarily unavailable.");
      setSent(res.ok);
      setLocalInbox(data.localInbox === true);
    } catch { setMessage("Sign-in is temporarily unavailable. Try again later."); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field label={role === "startups" ? "Company email" : "Yale email"}>
        <TextInput type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={role === "startups" ? "name@company.com" : "name@yale.edu"} required />
      </Field>
      <p className="text-small text-ink-3">For the sample, type <strong>{SAMPLE_EMAILS[role].split("@")[0]}</strong> or the full sample email.</p>
      {passwordMode && sampleLoginRole(email) !== role && <Field label="Password">
        <TextInput type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>}
      <Button type="submit" variant="signIn" size="lg" disabled={busy}>{busy ? passwordMode ? "Signing in" : "Sending link" : sampleLoginRole(email) === role ? "Open sample dashboard" : mode === "signup" ? "Send verification link" : passwordMode ? "Sign in" : "Send sign-in link"}</Button>
      {mode === "signin" && role !== "ocs" && <button type="button" className="block text-small font-medium text-ember underline hover:text-ember-ink"
        onClick={() => { setPasswordMode(!passwordMode); setMessage(""); setSent(false); }}>
        {passwordMode ? "Use an email link instead" : "Sign in with a password"}
      </button>}
      {localInbox && <Link href="/dev-inbox" className="block text-small font-medium text-ember underline hover:text-ember-ink">Open local inbox</Link>}
      {message ? <p role="status" className={sent ? "text-small text-moss-ink" : "text-small text-rust"}>{message}</p> : null}
      {role === "startups" ? (
        <div className="space-y-2 border-t border-hairline pt-4">
          <p className="text-small text-ink-2">This fictional startup workspace is separate from the demo. Your changes stay in this browser.</p>
          <Link href="/sample/startups" className="inline-flex rounded-full border border-line bg-raised px-4 py-2 text-small font-medium text-ember hover:border-ember hover:text-ember-ink">
            Open {SAMPLE_EMAILS[role]}
          </Link>
        </div>
      ) : (
        <p className="border-t border-hairline pt-4 text-small text-ink-2">
          Exploring Patron? <Link href={`/sample/${role}`} className="font-medium text-ember underline hover:text-ember-ink">Try {SAMPLE_EMAILS[role]}</Link>. This fictional workspace is separate from the demo. It opens without email.
        </p>
      )}
    </form>
  );
}

export function VerifyPilotLink() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function verify() {
    const token = window.location.hash.slice(1);
    if (!token) { setMessage("This link is missing or expired. Request a new one."); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const data = await res.json();
      if (res.ok && typeof data.path === "string" && /^\/(student|startup|ocs|account\/password)(\/|$)/.test(data.path)) {
        window.location.replace(data.path);
        return;
      }
      setMessage(data.message || "This link has expired. Request a new one.");
    } catch { setMessage("Sign-in is temporarily unavailable. Try again later."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4"><Button type="button" variant="signIn" size="lg" disabled={busy} onClick={verify}>{busy ? "Signing in" : "Confirm sign-in"}</Button>{message ? <p role="alert" className="text-small text-rust">{message}</p> : null}</div>;
}
