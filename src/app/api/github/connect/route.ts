import { connectRoute } from "@/server/github";

/** Connect GitHub: sends the student to install Patron's GitHub App on their own account (src/server/github.ts). */
export async function GET(request: Request) {
  return connectRoute(request);
}
