import { Strip } from "@/components/kit/tool";
import { SubNav } from "@/components/ui-client";
import { adminPage } from "@/server/admin-access";

// Reads live data on every request. Without this the production build freezes the pages at build time.
export const dynamic = "force-dynamic";
// Search engines never list it, even if a link leaks.
export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Each page checks again: a layout alone isn't enough to keep a page private.
  await adminPage();
  return (
    <main>
      {/* The night strip says this is admin and holds the tabs. Each page under it is a board that starts on the sheet. */}
      <Strip
        part="section"
        title="Admin"
        nav={
          <SubNav
            items={[
              { href: "/admin/students", label: "Students" },
              { href: "/admin/startups", label: "Startups" },
              { href: "/admin/removed", label: "Removed" },
              { href: "/admin/activity", label: "Activity" },
              { href: "/admin/live", label: "Live" },
            ]}
          />
        }
      />
      {children}
    </main>
  );
}
