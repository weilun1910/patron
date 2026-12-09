import { blobConfigured, saveUpload, uploadLimitBytes } from "@/ingest/upload-store";
import { NotOwnerError, requireStudentEdit } from "@/server/ownership";

/**
 * Saves an uploaded PDF and returns the locator to put on the source: data/uploads/<studentId>/<file>. On a laptop
 * that is a file on disk. With a Vercel Blob store connected it is a private blob at the same path
 * (src/ingest/upload-store.ts). Each student gets their own folder, and the add-source action only accepts a path
 * inside the folder of the student it is adding to.
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  const studentId = String(form.get("studentId") ?? "");
  if (!/^stu_[a-zA-Z0-9_-]{1,60}$/.test(studentId)) return Response.json({ error: "Open a student profile before uploading." }, { status: 400 });
  try {
    await requireStudentEdit(studentId);
  } catch (e) {
    if (e instanceof NotOwnerError) return Response.json({ error: e.message }, { status: 403 });
    throw e;
  }
  if (!(file instanceof File)) return Response.json({ error: "No file was sent." }, { status: 400 });
  const limit = uploadLimitBytes();
  if (file.size > limit) return Response.json({ error: `That file is over ${limit / (1024 * 1024)} MB.` }, { status: 400 });
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) return Response.json({ error: "Patron only reads PDFs for now." }, { status: 400 });
  // A hosted copy has no lasting disk, so without a Blob store the file would vanish with the request.
  if (process.env.VERCEL && !blobConfigured()) {
    return Response.json({ error: "This copy of Patron has nowhere to keep files yet, so it can't take PDFs. Add a link or describe the work instead." }, { status: 503 });
  }
  const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^\.+/, "").slice(-80) || "upload.pdf";
  const locator = `data/uploads/${studentId}/${Date.now().toString(36)}-${safe}`;
  await saveUpload(locator, new Uint8Array(await file.arrayBuffer()), process.cwd());
  return Response.json({ locator, label: file.name });
}
