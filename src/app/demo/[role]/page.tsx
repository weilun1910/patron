import { notFound } from "next/navigation";
import { DemoWorkspace, type DemoRole } from "@/components/demo/workspace";

type Query = Record<string, string | string[] | undefined>;

/** A query value that came once. A repeated one is treated as missing, so it falls back to the default. */
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);

export default async function DemoRolePage({ params, searchParams }: { params: Promise<{ role: string }>; searchParams: Promise<Query> }) {
  const role = (await params).role;
  if (role !== "student" && role !== "startup" && role !== "ocs") notFound();
  const query = await searchParams;
  // Maya is the student a founder can reach, so she is who the demo opens on. Omar is one click away in "Viewing as".
  return <DemoWorkspace role={role as DemoRole} tab={one(query.tab)} item={one(query.item)} person={one(query.person) === "omar" ? "omar" : "maya"} />;
}
