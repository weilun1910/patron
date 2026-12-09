import fs from "node:fs/promises";
import path from "node:path";

/**
 * Saves an uploaded PDF under data/uploads/<studentId>/ so the reader can open it, and returns the path to use
 * as the source locator. Each student gets their own folder, and the add-source action only accepts a path
 * inside the folder of the student it is adding to.
 */
export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  const studentId = String(form.get("studentId") ?? "");
  if (!/^stu_[a-zA-Z0-9_-]{1,60}$/.test(studentId)) return Response.json({ error: "Open a student profile before uploading." }, { status: 400 });
  if (!(file instanceof File)) return Response.json({ error: "No file was sent." }, { status: 400 });
  if (file.size > 15 * 1024 * 1024) return Response.json({ error: "That file is over 15 MB." }, { status: 400 });
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) return Response.json({ error: "Patron only reads PDFs for now." }, { status: 400 });
  const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^\.+/, "").slice(-80) || "upload.pdf";
  const dir = path.resolve(process.cwd(), "data/uploads", studentId);
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${safe}`;
  await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
  return Response.json({ locator: `data/uploads/${studentId}/${name}`, label: file.name });
}
