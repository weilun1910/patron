/**
 * Logos for the sample startups. Each file is in public/logos and came from the company's own website
 * (public/logos/CREDITS.md says where). They are shown only to identify the sample.
 *
 * A sample is looked up by its domain, which a visitor's copy of it keeps (copyOfStartup in src/core/sample-copies.ts),
 * so the copy shows its sample's logo without another query. Anything that is neither a sample nor a copy gets no logo
 * here, even with a matching domain, and the Logo component draws a monogram instead.
 *
 * To add one: put a square file of about 256px in public/logos, add a line below, and a line to CREDITS.md.
 */
import type { LogoRef } from "./types";

const LOGOS: Record<string, LogoRef> = {
  "eragon.ai": { src: "/logos/eragon.png", fit: "inset", tile: "light" },
  "extend.app": { src: "/logos/extend.png", fit: "bleed", tile: "dark" },
  "harvey.ai": { src: "/logos/harvey.png", fit: "bleed", tile: "dark" },
  "letta.com": { src: "/logos/letta.png", fit: "bleed", tile: "dark" },
  "magicpatterns.com": { src: "/logos/magic-patterns.webp", fit: "bleed", tile: "dark" },
  "phinity.ai": { src: "/logos/phinity-labs.png", fit: "inset", tile: "light" },
  "sapien.ai": { src: "/logos/sapien.png", fit: "bleed", tile: "light" },
};

/** The logo for a sample startup or a visitor's copy of one, else null. */
export function logoOf(s: { domain?: string | null; isSample: boolean; sampleOf?: string | null }): LogoRef | null {
  if (!s.isSample && !s.sampleOf) return null;
  const domain = (s.domain ?? "").trim().toLowerCase().replace(/^www\./, "");
  return (domain && LOGOS[domain]) || null;
}

/** Every logo file the manifest names, for the test that checks each one exists. */
export function logoFiles(): string[] {
  return Object.values(LOGOS).map((l) => l.src);
}
