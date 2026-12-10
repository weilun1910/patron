/**
 * The small mark beside a name: a startup's logo (StartupLogo) or a student's photo (Avatar). Server-safe, no hooks.
 * `className` is for spacing only: there is no class merging, so don't pass a display or a size.
 *
 * Both come in a few fixed sizes so every list lines up, load lazily with their size set so nothing shifts, and fall
 * back to a quiet monogram (the first letter, a hairline edge, a paper tile) when there is no file. A logo is a rounded
 * square and a photo is a circle, so a company and a person read differently at a glance.
 *
 * The name is always written next to the mark, so the image itself is hidden from screen readers.
 *
 * A student's photo is resolved on the server from their row (photoOf in src/core/photos.ts), only where their name is
 * already shown. Never pass one to anything a founder sees before the student approves an intro.
 */
import Image from "next/image";
import type { LogoRef } from "@/core/types";
import { cx } from "./ui";

export type FaceSize = 20 | 24 | 28 | 40 | 64;

const BOX: Record<FaceSize, string> = { 20: "size-5", 24: "size-6", 28: "size-7", 40: "size-10", 64: "size-16" };
/** The size class for a mark, for something that takes a mark's place (the bar a photo hides behind). */
export const faceBox = (size: FaceSize) => BOX[size];
// About a fifth of the side, so a small tile and a big one look like the same shape.
const SQUARE: Record<FaceSize, string> = { 20: "rounded-[5px]", 24: "rounded-[6px]", 28: "rounded-[7px]", 40: "rounded-[9px]", 64: "rounded-[14px]" };
const LETTER: Record<FaceSize, string> = { 20: "text-[10px]", 24: "text-[11px]", 28: "text-[12px]", 40: "text-[15px]", 64: "text-[24px]" };
const INSET: Record<FaceSize, string> = { 20: "p-[3px]", 24: "p-[4px]", 28: "p-[5px]", 40: "p-[7px]", 64: "p-[11px]" };

/** The first letter of the first and last words for a person, the first letter for a company. */
export function monogram(name: string, person: boolean): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const first = Array.from(words[0])[0] ?? "";
  const last = person && words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** A hairline drawn over the tile's edge, so a full-bleed icon gets the same edge as everything else. */
function Edge({ className }: { className: string }) {
  return <span aria-hidden className={cx("pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset", className)} />;
}

function Letters({ text, size, round, className }: { text: string; size: FaceSize; round: boolean; className?: string }) {
  return (
    <span aria-hidden className={cx("day relative inline-grid shrink-0 select-none place-items-center bg-paper font-medium leading-none tracking-[0.01em] text-ink-2", BOX[size], LETTER[size], round ? "rounded-full" : SQUARE[size], className)}>
      {text}
      <Edge className="ring-hairline" />
    </span>
  );
}

/** A startup's logo, or its first letter on a paper tile. */
export function StartupLogo({ name, logo, size = 28, className }: { name: string; logo?: LogoRef | null; size?: FaceSize; className?: string }) {
  if (!logo) return <Letters text={monogram(name, false)} size={size} round={false} className={className} />;
  return (
    <span aria-hidden className={cx("day relative inline-grid shrink-0 place-items-center overflow-hidden", BOX[size], SQUARE[size], logo.tile === "dark" ? "bg-ink" : "bg-raised", logo.fit === "inset" && INSET[size], className)}>
      <Image src={logo.src} alt="" width={size} height={size} unoptimized loading="lazy" className="size-full object-contain" />
      {/* A dark tile gets a faint light edge, so it still has one on the night ground. */}
      <Edge className={logo.tile === "dark" ? "ring-white/[0.14]" : "ring-ink/[0.09]"} />
    </span>
  );
}

/** A student's photo, or their initials on a paper circle. */
export function Avatar({ name, photo, size = 28, className }: { name: string; photo?: string | null; size?: FaceSize; className?: string }) {
  if (!photo) return <Letters text={monogram(name, true)} size={size} round className={className} />;
  return (
    <span aria-hidden className={cx("day relative inline-block shrink-0 overflow-hidden rounded-full bg-sunken", BOX[size], className)}>
      <Image src={photo} alt="" width={size} height={size} unoptimized loading="lazy" className="size-full object-cover" />
      <Edge className="ring-ink/10" />
    </span>
  );
}
