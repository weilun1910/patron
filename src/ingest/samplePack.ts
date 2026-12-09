/**
 * Sample packs: an invented student's documents under fixtures/students/<id>/artifacts/*.md,
 * read as if fetched. Each file starts with front matter (kind, title, url, trust, meta as one-line JSON).
 */
import path from "node:path";
import { readResolved, resolveSourcePath } from "./paths";
import type { FetchedArtifact, ReadContext } from "./types";
import { Trust } from "../core/types";

const KINDS = ["repo", "page", "document", "writing", "note"] as const;

export interface ParsedPack {
  front: Record<string, unknown>;
  body: string;
}

function stripComment(v: string): string {
  // Drop a trailing "# comment" that is outside quotes/braces.
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (c === "#" && depth === 0 && (i === 0 || /\s/.test(v[i - 1]))) return v.slice(0, i).trimEnd();
  }
  return v.trimEnd();
}

function parseValue(raw: string): unknown {
  const v = stripComment(raw).trim();
  if (v === "" || v === "null" || v === "~") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v.startsWith("{") || v.startsWith("[")) {
    try {
      return JSON.parse(v);
    } catch {
      // Relaxed: unquoted keys, single quotes, trailing commas.
      try {
        const fixed = v
          .replace(/'/g, '"')
          .replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":')
          .replace(/,\s*([}\]])/g, "$1");
        return JSON.parse(fixed);
      } catch {
        return v;
      }
    }
  }
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  return v;
}

/** Parses front matter + body. Tolerant: missing front matter gives an empty object. */
export function parseSamplePack(content: string): ParsedPack {
  const text = content.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { front: {}, body: text.trim() };
  const front: Record<string, unknown> = {};
  let lastKey: string | null = null;
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const kv = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (kv) {
      lastKey = kv[1];
      front[lastKey] = parseValue(kv[2]);
    } else if (lastKey && typeof front[lastKey] === "string") {
      front[lastKey] = `${front[lastKey]} ${line.trim()}`; // folded continuation
    }
  }
  return { front, body: m[2].trim() };
}

export function packToArtifact(parsed: ParsedPack, fallbackTitle: string): FetchedArtifact {
  const f = parsed.front;
  const kind = KINDS.includes(f.kind as (typeof KINDS)[number]) ? (f.kind as FetchedArtifact["kind"]) : "document";
  const trustParsed = Trust.safeParse(f.trust);
  const meta = f.meta && typeof f.meta === "object" && !Array.isArray(f.meta) ? (f.meta as Record<string, unknown>) : {};
  return {
    kind,
    title: typeof f.title === "string" && f.title.trim() ? f.title.trim() : fallbackTitle,
    url: typeof f.url === "string" && /^https?:\/\//.test(f.url) ? f.url : null,
    text: parsed.body,
    trust: trustParsed.success ? trustParsed.data : "document",
    // `private: true` in the front matter: a sample private repo, read and shown exactly like a real one after reading.
    meta: { ...meta, samplePack: true, ...(f.private === true ? { private: true } : {}) },
  };
}

/** Reads a sample pack. Only the seed scripts may (ctx.allowFixtures); see src/ingest/paths.ts. */
export async function readSamplePack(locator: string, ctx: ReadContext): Promise<FetchedArtifact[]> {
  const r = resolveSourcePath(locator, ctx, "sample_pack");
  const content = (await readResolved(r, `Sample pack file not found: ${locator}`)).toString("utf8");
  return [packToArtifact(parseSamplePack(content), path.basename(r.abs, path.extname(r.abs)))];
}
