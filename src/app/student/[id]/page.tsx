import { notFound } from "next/navigation";
import { StudentWorkspace } from "@/components/student/workspace";
import { getProfile, getStrengtheningTips, listSuggestions } from "@/server/students";
import { studentPage } from "@/server/ownership";

// How long the actions on this page may keep running on a host (seconds). A profile build runs in the background of the
// click that starts it. 300 is the most Vercel's free Hobby plan allows. On Pro this can go up to 800
// (docs/running.md, "Putting it online").
export const maxDuration = 300;

export default async function StudentHome({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await studentPage(id);
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  const [suggestions, tips] = await Promise.all([listSuggestions(id).catch(() => []), getStrengtheningTips(id).catch(() => [])]);
  return <StudentWorkspace graph={graph} suggestions={suggestions.filter((s) => s.status === "open")} tips={tips} readOnly={access === "view"} />;
}
