import { redirect } from "next/navigation";
import { dashboardPath, pageRole } from "@/server/pilot-auth";

export default async function StudentEntry() {
  redirect(dashboardPath(await pageRole("students")));
}
