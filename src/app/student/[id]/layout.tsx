import { SubNav } from "@/components/ui-client";
import { getIntrosForStudent } from "@/server/startups";

export default async function StudentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  let waiting = 0;
  try {
    waiting = (await getIntrosForStudent(id)).filter((i) => i.status === "requested").length;
  } catch {}
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pt-3">
      <SubNav
        items={[
          { href: `/student/${id}`, label: "Your work", exact: true },
          { href: `/student/${id}/preview`, label: "What startups see" },
          { href: `/student/${id}/intros`, label: "Intros", count: waiting },
          { href: `/student/${id}/preferences`, label: "Preferences" },
        ]}
      />
      <div className="pb-24 pt-9">{children}</div>
    </div>
  );
}
