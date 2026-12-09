import { notFound, redirect } from "next/navigation";
import { Field, Page, Title, buttonClass, inputClass } from "@/components/ui";
import { adminMode } from "@/core/admin-key";
import { isAdmin } from "@/server/admin-access";

export const dynamic = "force-dynamic";
// Search engines never list it, even if a link leaks.
export const metadata = { robots: { index: false, follow: false } };

/** The admin passcode page online (src/core/admin-key.ts). A plain form, so it works before any script loads. */
export default async function AdminEnter({ searchParams }: { searchParams: Promise<{ wrong?: string }> }) {
  if (adminMode() === "off") notFound();
  if (await isAdmin()) redirect("/admin");
  const { wrong } = await searchParams;
  return (
    <Page narrow>
      <p className="text-small font-medium text-ink-3">Admin</p>
      <Title className="mt-2">Type the admin passcode</Title>
      <p className="mt-1.5 text-ink-2">It&apos;s the one set on Vercel. This browser remembers it for 30 days.</p>
      <form method="post" action="/api/admin/enter" className="mt-6 max-w-[360px] space-y-4">
        <Field label="Passcode">
          <input type="password" name="passcode" required autoFocus autoComplete="current-password" className={`${inputClass} h-10`} />
        </Field>
        {wrong ? <p className="text-small text-rust">That passcode isn&apos;t right.</p> : null}
        <button type="submit" className={buttonClass("primary", "md")}>
          Open the admin page
        </button>
      </form>
    </Page>
  );
}
