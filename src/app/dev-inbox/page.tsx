import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { localInboxEnabled, readDevMessages } from "@/server/dev-inbox";
import { Raised } from "@/components/kit";

export const dynamic = "force-dynamic";

export default async function DevInboxPage() {
  if (!localInboxEnabled((await headers()).get("host"))) notFound();
  const messages = await readDevMessages();
  return (
    <main className="mx-auto max-w-2xl space-y-5 px-6 py-10">
      <h1 className="font-serif text-display text-ink">Local verification inbox</h1>
      <p className="text-body text-ink-2">Development only. Messages stay on this computer and are never delivered to real inboxes. Anyone with access to this local server can open these links.</p>
      {messages.length === 0 ? <p className="text-ink-2">No unexpired messages yet. Request a verification link from sign-in or sign-up.</p> : (
        <div className="space-y-3">
          {messages.map((message) => (
            <Raised key={message.token} className="space-y-2 p-5">
              <p className="font-medium text-ink">To {message.email}</p>
              <p className="text-small text-ink-3">Role {message.role}</p>
              <a className="text-small font-medium text-ink underline" href={`/login/verify#${message.token}`}>Open verification link</a>
            </Raised>
          ))}
        </div>
      )}
      <Link href="/signup/startups" className="text-small text-ink underline">Back to startup sign-up</Link>
    </main>
  );
}
