/** PDF reader (unpdf, pure JS). A resume is the student's own claims, so it is read as self_reported. */
import type { FetchedArtifact, ReadContext } from "./types";
import { SkipSourceError } from "./types";
import { resolveSourcePath } from "./paths";
import { readSourceFile } from "./upload-store";
import { tidyText } from "./scrub";

export function looksLikeResume(fileLabel: string, text: string): boolean {
  if (/r[eé]sum[eé]|\bcv\b|curriculum vitae/i.test(fileLabel)) return true;
  const head = text.slice(0, 4000);
  const sections = ["education", "experience", "skills", "projects"].filter((s) => new RegExp(`^\\s*${s}\\b`, "im").test(head)).length;
  return sections >= 3;
}

export async function readPdfBuffer(buf: Uint8Array): Promise<{ text: string; pages: number }> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(buf);
  const { text, totalPages } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [text];
  return { text: tidyText(pages.join("\n\n")), pages: totalPages };
}

export async function readPdf(locator: string, label: string, ctx: ReadContext): Promise<FetchedArtifact[]> {
  const buf = await readSourceFile(resolveSourcePath(locator, ctx, "pdf"), ctx.rootDir, `PDF not found: ${label}`);
  const { text, pages } = await readPdfBuffer(new Uint8Array(buf));
  if (text.length < 40) throw new SkipSourceError("This PDF has no text Patron can read. It may be a scanned image.");
  const resume = looksLikeResume(label, text);
  return [
    {
      kind: "document",
      title: label.replace(/\.pdf$/i, "") || "Document",
      url: null,
      text,
      trust: resume ? "self_reported" : "document",
      meta: { pages, resume },
    },
  ];
}
