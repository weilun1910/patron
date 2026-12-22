"use client";

import { useState } from "react";
import { Button, Field, TextInput } from "@/components/ui";

type PasswordProps = {
  resetToken?: string;
  onCancel?: () => void;
  onInvalid?: (reason: string) => void;
};

export function PasswordSetup({ resetToken, onCancel, onInvalid }: PasswordProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (password.length < 12 || password.length > 128) { setMessage("Use between 12 and 128 characters."); return; }
    if (password !== confirm) { setMessage("The passwords don't match."); return; }
    setBusy(true);
    try {
      const res = await fetch(resetToken ? "/api/auth/verify" : "/api/auth/password/setup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(resetToken ? { intent: "reset", token: resetToken, password } : { password }),
      });
      const data = await res.json();
      if (res.ok && typeof data.path === "string" && /^\/(student|startup|ocs)(\/|$)/.test(data.path)) {
        window.location.replace(data.path);
        return;
      }
      if (resetToken && res.status === 400 && onInvalid) return onInvalid(data.message);
      setMessage(data.message || "Unable to set password.");
    } catch { setMessage("Unable to set password. Try again."); }
    finally { setBusy(false); }
  }
  return <form className="space-y-4" onSubmit={submit}>
    <Field label={resetToken ? "New password" : "Password"} hint="Use at least 12 characters.">
      <TextInput type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={12} maxLength={128} required />
    </Field>
    <Field label="Confirm password">
      <TextInput type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={12} maxLength={128} required />
    </Field>
    <Button type="submit" variant={resetToken ? "signIn" : "primary"} disabled={busy}>{busy ? "Saving password" : resetToken ? "Reset password and sign in" : "Continue to workspace"}</Button>
    {onCancel && <button type="button" className="block text-small font-medium text-ember underline hover:text-ember-ink" disabled={busy} onClick={onCancel}>Back to sign-in</button>}
    {message && <p role="alert" className="text-small text-rust">{message}</p>}
  </form>;
}
