import { redirect } from "next/navigation";
import { adminPage } from "@/server/admin-access";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  await adminPage();
  redirect("/admin/students");
}
