/** Authorize the sender once and save its refresh token without printing it. */
import "../src/core/env";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";

const clientId = process.env.GMAIL_CLIENT_ID;
const clientSecret = process.env.GMAIL_CLIENT_SECRET;
const sender = (process.env.PATRON_GMAIL_FROM || "patron.yale@gmail.com").toLowerCase();
const redirectUri = "http://127.0.0.1:4389/oauth2/callback";
const sendScope = "https://www.googleapis.com/auth/gmail.send";

async function saveSettings(settings: Record<string, string>) {
  const file = path.resolve(".env.local");
  let contents = await fs.readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return "";
  });
  for (const [key, value] of Object.entries(settings)) {
    const line = `${key}=${JSON.stringify(value)}`;
    const pattern = new RegExp(`^${key}=.*$`, "gm");
    contents = contents.match(pattern) ? contents.replace(pattern, line) : contents.trimEnd() + "\n" + line + "\n";
  }
  await fs.writeFile(file, contents, { mode: 0o600 });
  await fs.chmod(file, 0o600);
}

async function main() {
  if (!clientId || !clientSecret) throw new Error("Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in .env.local first.");
  if (!/^[a-z0-9.]+@gmail\.com$/.test(sender)) throw new Error("Set PATRON_GMAIL_FROM to the intended Gmail address.");
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code",
    scope: `openid email ${sendScope}`, access_type: "offline", prompt: "consent",
    login_hint: sender, state, code_challenge: challenge, code_challenge_method: "S256",
  }).toString();

  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    const incoming = new URL(req.url ?? "/", redirectUri);
    if (incoming.pathname !== "/oauth2/callback" || incoming.searchParams.get("state") !== state) {
      res.writeHead(400).end("Invalid authorization request.");
      return;
    }
    const code = incoming.searchParams.get("code");
    try {
      if (!code) throw new Error("Authorization declined.");
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret,
          redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: verifier }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error("Token exchange failed.");
      const token = await response.json() as { access_token?: string; refresh_token?: string; scope?: string };
      if (!token.scope?.split(" ").includes(sendScope)) {
        throw new Error("Gmail sending permission was not granted. Run setup again and select Send email on your behalf.");
      }
      if (!token.access_token || !token.refresh_token) throw new Error("Google did not provide offline access. Run setup again.");
      const identity = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10_000),
      });
      const account = await identity.json() as { email?: string; email_verified?: boolean };
      if (!identity.ok || !account.email_verified || account.email?.toLowerCase() !== sender) {
        throw new Error("Authorize the Gmail account configured as PATRON_GMAIL_FROM.");
      }
      await saveSettings({ PATRON_EMAIL_PROVIDER: "gmail", PATRON_GMAIL_FROM: sender, GMAIL_REFRESH_TOKEN: token.refresh_token });
      res.end("Gmail is connected. You can close this tab and restart Patron.");
      console.log("Gmail connected. Settings saved to .env.local. Restart Patron.");
    } catch (error) {
      res.writeHead(400).end("Authorization failed. Check the terminal and try again.");
      console.error(error instanceof Error ? error.message : "Authorization failed.");
      process.exitCode = 1;
    } finally {
      clearTimeout(timeout);
      server.close();
    }
  });
  const timeout = setTimeout(() => { console.error("Authorization timed out."); process.exitCode = 1; server.close(); }, 30 * 60_000);
  server.on("error", () => { clearTimeout(timeout); console.error("Could not start the local OAuth callback."); process.exitCode = 1; });
  server.listen(4389, "127.0.0.1", () => console.log(`Open this URL and authorize ${sender}:\n\n${url}\n`));
}
main().catch((error) => { console.error(error instanceof Error ? error.message : "Setup failed."); process.exitCode = 1; });
