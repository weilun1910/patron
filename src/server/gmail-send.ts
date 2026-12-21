import "server-only";
import { normalizedEmail } from "@/core/pilot-auth";

export function gmailConfigured(env: Record<string, string | undefined> = process.env): boolean {
  const from = normalizedEmail(env.PATRON_GMAIL_FROM);
  return !!(from?.endsWith("@gmail.com") && env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN);
}

/** Send through the authorized Gmail account using the narrow gmail.send scope. */
export async function sendGmail(to: string, subject: string, text: string): Promise<void> {
  const from = normalizedEmail(process.env.PATRON_GMAIL_FROM);
  const recipient = normalizedEmail(to);
  if (!gmailConfigured() || !from || !recipient || /[\r\n]/.test(subject)) throw new Error("Gmail is not configured.");
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token", client_id: process.env.GMAIL_CLIENT_ID!,
      client_secret: process.env.GMAIL_CLIENT_SECRET!, refresh_token: process.env.GMAIL_REFRESH_TOKEN!,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenResponse.ok) throw new Error("Gmail authorization failed.");
  const token = await tokenResponse.json() as { access_token?: string };
  if (!token.access_token) throw new Error("Gmail authorization failed.");
  const body = Buffer.from(text, "utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n") ?? "";
  const mime = [
    `From: Patron <${from}>`, `To: ${recipient}`, `Subject: ${subject}`,
    "MIME-Version: 1.0", 'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64", "", body,
  ].join("\r\n");
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(mime).toString("base64url") }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Gmail could not send the message.");
}
