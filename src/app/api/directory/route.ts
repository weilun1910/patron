import { loadStudentDirectory } from "@/lib/directory";

/**
 * The student "viewing as" list. It is fetched by the picker on the student side only, so a founder or OCS
 * page never carries student names. With no login in the MVP this picker is the stand-in for signing in.
 */
export async function GET() {
  try {
    return Response.json({ students: await loadStudentDirectory() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ students: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
