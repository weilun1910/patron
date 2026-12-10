import { notFound, redirect } from "next/navigation";
import { PasscodePage } from "@/components/kit/gate";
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
    <PasscodePage
      eyebrow="Admin"
      title="Type the admin passcode"
      lead="It's the one set on Vercel. This browser remembers it for 30 days."
      action="/api/admin/enter"
      wrong={wrong ? "That passcode isn't right." : null}
      submit="Open the admin page"
    />
  );
}
