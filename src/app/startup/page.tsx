import { redirect } from "next/navigation";
import { dashboardPath, pageRole } from "@/server/pilot-auth";

export default async function StartupEntry() {
  redirect(dashboardPath(await pageRole("startups")));
}
