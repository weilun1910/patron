import { notFound } from "next/navigation";
import { StudentWorkspace } from "@/components/student/workspace";
import { getProfile, getStrengtheningTips, listSuggestions } from "@/server/students";
import { studentPage } from "@/server/ownership";

// How long the actions on this page may keep running on a host (seconds). A profile build runs in the background
// of the click that starts it and needs up to about six minutes. 800 is the most Vercel Pro allows. On the free
// Hobby plan the most is 300, so set this to 300 there (docs/running.md, "Putting it online").
export const maxDuration = 800;

export default async function StudentHome({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await studentPage(id);
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  const [suggestions, tips] = await Promise.all([listSuggestions(id).catch(() => []), getStrengtheningTips(id).catch(() => [])]);
  return <StudentWorkspace graph={graph} suggestions={suggestions.filter((s) => s.status === "open")} tips={tips} readOnly={access === "view"} />;
}
