import { callbackRoute } from "@/server/github";

/** Where GitHub sends the student back after installing Patron's GitHub App (src/server/github.ts). */
export async function GET(request: Request) {
  return callbackRoute(request);
}
