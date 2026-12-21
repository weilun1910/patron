"use client";

import { useState } from "react";
import { Button, Field, TextInput } from "@/components/ui";

export function PasswordSetup() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 12 || password.length > 128) { setMessage("Use between 12 and 128 characters."); return; }
    if (password !== confirm) { setMessage("The passwords don't match."); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/password/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      const data = await res.json();
      if (res.ok && typeof data.path === "string" && /^\/(student|startup|ocs)(\/|$)/.test(data.path)) {
        window.location.replace(data.path);
        return;
      }
      setMessage(data.message || "Unable to set password.");
    } catch { setMessage("Unable to set password. Try again."); }
    finally { setBusy(false); }
  }
  return <form className="space-y-4" onSubmit={submit}>
    <Field label="Password" hint="Use at least 12 characters.">
      <TextInput type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={12} maxLength={128} required />
    </Field>
    <Field label="Confirm password">
      <TextInput type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={12} maxLength={128} required />
    </Field>
    <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving password" : "Continue to workspace"}</Button>
    {message && <p role="alert" className="text-small text-rust">{message}</p>}
  </form>;
}
