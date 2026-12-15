import { notFound } from "next/navigation";
import { DemoWorkspace, type DemoRole } from "@/components/demo/workspace";

export default async function DemoRolePage({ params, searchParams }: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ tab?: string; person?: string; item?: string }>;
}) {
  const role = (await params).role;
  if (role !== "student" && role !== "startup" && role !== "ocs") notFound();
  const query = await searchParams;
  return <DemoWorkspace role={role as DemoRole} tab={query.tab} item={query.item} person={query.person === "maya" ? "maya" : "omar"} />;
}
