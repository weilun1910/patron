import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { appOrigin, LINK_MINUTES, tokenHash, validToken, type PilotRole } from "@/core/pilot-auth";

type Message = { email: string; role: PilotRole; token: string; expiresAt: number };
const directory = path.join(process.cwd(), "data", "dev-inbox");

/** Never enable a local mailbox on a production build or non-loopback origin. */
export function localInboxEnabled(host: string | null, env: Record<string, string | undefined> = process.env): boolean {
  if (env.PATRON_EMAIL_PROVIDER === "gmail") return false;
  if (env.NODE_ENV !== "development" || env.PATRON_DEV_INBOX !== "1" || !host) return false;
  const origin = appOrigin(env);
  if (!origin) return false;
  try {
    if (!["localhost", "127.0.0.1"].includes(new URL(env.DATABASE_URL ?? "").hostname)) return false;
  } catch { return false; }
  const url = new URL(origin);
  return url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) && host.toLowerCase() === url.host.toLowerCase();
}

export async function removeDevMessage(hash: string) {
  if (/^[a-f0-9]{64}$/.test(hash)) await fs.unlink(path.join(directory, hash + ".json")).catch(() => {});
}

export async function captureDevMessage(email: string, role: PilotRole, token: string) {
  if (!validToken(token)) throw new Error("Invalid token.");
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(directory, tokenHash(token) + ".json"), JSON.stringify({
    email, role, token, expiresAt: Date.now() + LINK_MINUTES * 60_000,
  }), { mode: 0o600, flag: "wx" });
}

/** Only call after checking localInboxEnabled against the request host. */
export async function readDevMessages(): Promise<Message[]> {
  const files = await fs.readdir(directory).catch(() => [] as string[]);
  const messages: Message[] = [];
  for (const file of files.filter((f) => /^[a-f0-9]{64}\.json$/.test(f))) {
    const location = path.join(directory, file);
    const item = await fs.readFile(location, "utf8").then((s) => JSON.parse(s) as Message).catch(() => null);
    if (!item || !validToken(item.token) || item.expiresAt <= Date.now()) {
      await fs.unlink(location).catch(() => {});
      continue;
    }
    messages.push(item);
  }
  return messages.sort((a, b) => b.expiresAt - a.expiresAt).slice(0, 100);
}
