import { notFound } from "next/navigation";
import { StudentWorkspace } from "@/components/student/workspace";
import { getProfile, getStrengtheningTips, listSuggestions } from "@/server/students";

export default async function StudentHome({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  const [suggestions, tips] = await Promise.all([listSuggestions(id).catch(() => []), getStrengtheningTips(id).catch(() => [])]);
  return <StudentWorkspace graph={graph} suggestions={suggestions.filter((s) => s.status === "open")} tips={tips} />;
}
