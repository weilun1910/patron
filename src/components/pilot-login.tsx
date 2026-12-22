"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PilotRole } from "@/core/pilot-auth";
import { SAMPLE_EMAILS, sampleLoginRole } from "@/core/patron-sample";
import { PasswordSetup } from "@/components/password-setup";
import { Button, Field, TextInput } from "@/components/ui";

type LoginProps = {
  role: PilotRole;
  mode?: "signin" | "signup";
  delivery?: "email" | "local" | "unavailable";
  useLink?: boolean;
};

export function PilotLogin({ role, mode = "signin", delivery = "unavailable", useLink = false }: LoginProps) {
  const signin = mode === "signin";
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [localInbox, setLocalInbox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [passwordMode, setPasswordMode] = useState(signin && role !== "ocs" && !useLink);
  const [password, setPassword] = useState("");
  const sample = sampleLoginRole(email);
  const openSample = signin && sample === role;
  const unavailable = delivery === "unavailable";
  const action = openSample ? "Open sample dashboard" : !signin ? "Send verification link" : passwordMode ? "Sign in" : "Send sign-in link";
  function clearStatus() {
    setMessage("");
    setSent(false);
    setLocalInbox(false);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    clearStatus();
    if (sample) {
      if (!signin) {
        setMessage("That address belongs to a sample account. Use your own email to sign up.");
        return;
      }
      if (sample !== role) {
        setMessage("This sample belongs to a different role. Use the sample shown below.");
        return;
      }
      router.push(`/sample/${role}`);
      return;
    }
    if (!passwordMode && unavailable) return;
    setBusy(true);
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
    <form onSubmit={submit} className="space-y-5" noValidate={signin && !!sample}>
      {unavailable && <p role="status" className="text-small text-ink-2">
        {!signin ? "Patron can’t send email links yet, so sign-up is unavailable." : role === "ocs"
          ? "Patron can’t send email links yet. You can still open the OCS sample below."
          : "You can sign in with your password. If you’ve forgotten it, Patron can’t send you a sign-in link yet."}
      </p>}
      {delivery === "local" && !passwordMode && <p className="text-small text-ink-2">Links go to the local inbox on this computer. Patron won’t send an email.</p>}
      <Field label={role === "startups" ? "Company email" : "Yale email"}
        hint={role === "students" ? "Use the same Yale email each time. Different addresses open separate accounts." : undefined}>
        <TextInput type="email" autoComplete="email" value={email} disabled={busy} onChange={(e) => { setEmail(e.target.value); clearStatus(); }} placeholder={role === "startups" ? "name@company.com" : "name@yale.edu"} required />
      </Field>
      {signin && <p className="text-small text-ink-3">For the sample, type <strong>{SAMPLE_EMAILS[role].split("@")[0]}</strong> or the full sample email.</p>}
      {passwordMode && !sample && <Field label="Password">
        <TextInput type="password" autoComplete="current-password" value={password} disabled={busy} onChange={(e) => { setPassword(e.target.value); clearStatus(); }} minLength={12} maxLength={128} required />
      </Field>}
      <Button type="submit" variant="signIn" size="lg" disabled={busy || (!passwordMode && unavailable && !openSample)}>
        {busy ? passwordMode ? "Signing in" : "Sending link" : action}
      </Button>
      {signin && role !== "ocs" && !sample && !unavailable && <button type="button" disabled={busy} className="block text-small font-medium text-ember underline hover:text-ember-ink"
        onClick={() => { setPasswordMode(!passwordMode); setPassword(""); clearStatus(); }}>
        {passwordMode ? "Forgot your password? Get an email link" : "Sign in with a password"}
      </button>}
      {signin && !passwordMode && !sample && role !== "ocs" && !unavailable &&
        <p className="text-small text-ink-2">Open the link to sign in or reset your password.</p>}
      {localInbox && <Link href="/dev-inbox" className="block text-small font-medium text-ember underline hover:text-ember-ink">Open local inbox</Link>}
      {message ? <p role={sent ? "status" : "alert"} className={sent ? "text-small text-moss-ink" : "text-small text-rust"}>{message}</p> : null}
      {signin && (role === "startups" ? (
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
      ))}
    </form>
  );
}

function watchLink(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function VerifyPilotLink() {
  const token = useSyncExternalStore(watchLink, () => window.location.hash.slice(1), () => null);
  return <ConfirmLink key={token} token={token} />;
}

function ConfirmLink({ token }: { token: string | null }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetting, setResetting] = useState(false);
  const broken = token !== null && !/^[A-Za-z0-9_-]{43}$/.test(token);
  const error = broken ? "This link is incomplete. Request a new one." : message;
  useEffect(() => {
    if (!token || broken) return;
    const controller = new AbortController();
    // This read cannot consume a link. Confirmation still needs a button press.
    void fetch("/api/auth/verify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, intent: "reset-options" }), signal: controller.signal,
    }).then(async (res) => {
      if (!res.ok) return;
      const data = await res.json();
      if (!controller.signal.aborted && typeof data.email === "string") setResetEmail(data.email);
    }).catch(() => { /* The ordinary confirmation button still works. */ });
    return () => controller.abort();
  }, [token, broken]);
  async function verify() {
    if (!token || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const data = await res.json();
      if (res.ok && typeof data.path === "string" && /^\/(student|startup|ocs|account\/password)(\/|$)/.test(data.path)) {
        window.location.replace(data.path);
        return;
      }
      setInvalid(res.status === 400);
      setMessage(data.message || "Patron couldn’t verify your link. Request a new one.");
    } catch { setMessage("Sign-in is temporarily unavailable. Try again later."); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      {resetting && resetEmail && token && !invalid ? <>
        <p className="text-small text-ink-2">Resetting the password for {resetEmail} signs you out on your other devices.</p>
        <PasswordSetup resetToken={token} onCancel={() => setResetting(false)}
          onInvalid={(reason) => { setInvalid(true); setMessage(reason); }} />
      </> : !broken && !invalid && <>
        <Button type="button" variant="signIn" size="lg" disabled={busy || !token} onClick={verify}>{busy ? "Signing in" : "Confirm sign-in"}</Button>
        {resetEmail && <button type="button" disabled={busy} className="block text-small font-medium text-ember underline hover:text-ember-ink"
          onClick={() => { setMessage(""); setResetting(true); }}>Reset your password</button>}
      </>}
      {error && <>
        <p role="alert" className="text-small text-rust">{error}</p>
        <nav aria-label="Request a new link" className="flex flex-wrap gap-4 text-small font-medium text-ember underline">
          <Link href="/login/students?method=link">Student sign-in</Link>
          <Link href="/login/startups?method=link">Startup sign-in</Link>
          <Link href="/login/ocs">OCS sign-in</Link>
        </nav>
      </>}
    </div>
  );
}
