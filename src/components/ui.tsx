/**
 * Patron's small set of building blocks. Server-safe: no hooks in this file.
 * Anything that moves or holds state lives in ui-client.tsx.
 */
import Link from "next/link";
import { IconCheck, IconDocument, IconLock, IconPen } from "./icons";
import type { FitLevel, Trust } from "@/core/types";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------- layout ---------- */

export function Page({ children, className, narrow }: { children: React.ReactNode; className?: string; narrow?: boolean }) {
  return <main className={cx("mx-auto w-full px-6 pb-24 pt-10", narrow ? "max-w-[760px]" : "max-w-[1200px]", className)}>{children}</main>;
}

export function Card({ children, className, as: As = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  return <As className={cx("rounded-card border border-hairline bg-surface", className)}>{children}</As>;
}

/** The one serif moment a screen is allowed. */
export function Title({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h1 className={cx("font-serif text-title font-medium text-ink", className)}>{children}</h1>;
}

export function Heading({ children, className, as: As = "h2" }: { children: React.ReactNode; className?: string; as?: "h2" | "h3" }) {
  return <As className={cx("text-heading font-semibold text-ink", className)}>{children}</As>;
}

/** Small grey label above a group. Sentence case, never tracked-out capitals. */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cx("text-label font-medium text-ink-3", className)}>{children}</p>;
}

export function Hint({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cx("text-small text-ink-3", className)}>{children}</p>;
}

/* ---------- buttons ---------- */

type ButtonVariant = "primary" | "signIn" | "secondary" | "quiet" | "approve" | "danger";
type ButtonSize = "sm" | "md" | "lg";

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", extra?: string) {
  return cx(
    "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium",
    "transition-[background-color,border-color,color,transform,opacity] duration-150 ease-out active:scale-[0.97]",
    "disabled:pointer-events-none disabled:opacity-40",
    size === "sm" && "h-8 px-3 text-small",
    size === "md" && "h-9 px-4 text-small",
    size === "lg" && "h-11 px-5 text-body",
    // `on-ink`, `on-moss` and the tint of ink on hover follow the ground, so these pills are light on night with dark type.
    variant === "primary" && "bg-ink text-on-ink hover:bg-ink/88",
    variant === "signIn" && "bg-copper text-on-ink hover:bg-copper-ink",
    variant === "secondary" && "border border-line bg-raised text-ink hover:border-ember",
    variant === "quiet" && "text-ink-2 hover:bg-sunken hover:text-ink",
    variant === "approve" && "bg-moss text-on-moss hover:bg-moss-ink",
    variant === "danger" && "text-rust hover:bg-rust-soft",
    extra,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button type="button" {...rest} className={buttonClass(variant, size, className)}>
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  variant = "secondary",
  size = "md",
  className,
  children,
  external,
}: {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: React.ReactNode;
  external?: boolean;
}) {
  if (external) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={buttonClass(variant, size, className)}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

/* ---------- pills and chips ---------- */

type Tone = "neutral" | "ember" | "moss" | "slate" | "rust" | "ink";

export function Pill({ tone = "neutral", children, className, dot }: { tone?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span
      className={cx(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-label font-medium",
        tone === "neutral" && "bg-sunken text-ink-2",
        tone === "ember" && "bg-ember-soft text-ember-ink",
        tone === "moss" && "bg-moss-soft text-moss-ink",
        tone === "slate" && "bg-slate-soft text-slate",
        tone === "rust" && "bg-rust-soft text-rust",
        tone === "ink" && "bg-ink text-on-ink",
        className,
      )}
    >
      {dot ? <span className={cx("size-1.5 rounded-full", tone === "moss" ? "bg-moss" : tone === "ember" ? "bg-ember" : tone === "rust" ? "bg-rust" : tone === "slate" ? "bg-slate" : "bg-ink-3")} /> : null}
      {children}
    </span>
  );
}

export const TRUST_LABEL: Record<Trust, string> = {
  verified: "Read by Patron",
  document: "Uploaded document",
  self_reported: "Self-described",
};

export const TRUST_EXPLAINED: Record<Trust, string> = {
  verified: "Patron opened the work itself, like a repo, a live page or a publication.",
  document: "Patron read a file the student uploaded, like a paper, a deck or a report.",
  self_reported: "Described in the student’s own words. There was nothing to open, so it counts for less.",
};

/** How much Patron can vouch for a piece of evidence. Colour and outline carry the meaning everywhere. */
export function TrustChip({ trust, className, short }: { trust: Trust; className?: string; short?: boolean }) {
  const label = short ? (trust === "verified" ? "Read" : trust === "document" ? "Document" : "Self-described") : TRUST_LABEL[trust];
  return (
    <span
      title={TRUST_EXPLAINED[trust]}
      className={cx(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-label font-medium",
        trust === "verified" && "bg-moss-soft text-moss-ink",
        trust === "document" && "bg-slate-soft text-slate",
        trust === "self_reported" && "border border-dashed border-ink-4 text-ink-3",
        className,
      )}
    >
      {trust === "verified" ? <IconCheck className="size-3" strokeWidth={2} /> : trust === "document" ? <IconDocument className="size-3" /> : <IconPen className="size-3" />}
      {label}
    </span>
  );
}

/** A tiny dot for dense places where a whole chip would shout. */
export function TrustDot({ trust, className }: { trust: Trust; className?: string }) {
  return (
    <span
      title={TRUST_LABEL[trust]}
      className={cx(
        "inline-block size-2 shrink-0 rounded-full",
        trust === "verified" && "bg-moss",
        trust === "document" && "bg-slate",
        trust === "self_reported" && "border border-dashed border-ink-3",
        className,
      )}
    />
  );
}

/* ---------- redaction ---------- */

/** A black bar standing in for something a founder cannot see yet. */
export function Redacted({ width = 96, className, label }: { width?: number; className?: string; label?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 align-middle", className)} title={label ?? "Hidden until the student approves"}>
      <span className="inline-block h-[0.95em] rounded-[3px] bg-ink" style={{ width }} />
      <IconLock className="size-3 text-ink-3" />
    </span>
  );
}

/* ---------- fit levels ---------- */

export const LEVEL_WORD: Record<FitLevel, string> = { 0: "Not shown", 1: "Some sign", 2: "Solid", 3: "Strong" };

/** Three segments. Never a percentage: the level is a judgment, not a measurement. */
export function LevelBar({ level, className }: { level: FitLevel; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-[3px]", className)} role="img" title={LEVEL_WORD[level]} aria-label={LEVEL_WORD[level]}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={cx("h-1.5 w-5 rounded-full", i <= level ? (level === 1 ? "bg-ink-4" : "bg-moss") : "bg-hairline")} />
      ))}
    </span>
  );
}

/* ---------- forms ---------- */

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="text-small font-medium text-ink">{label}</span>
      {hint ? <span className="ml-2 text-label text-ink-3">{hint}</span> : null}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

/**
 * A text field. Focused, its own border turns blue and thickens to 2px, and that is its focus ring: the page's ring
 * (globals.css, `:focus-visible`) is switched off here, or the field would wear two frames.
 */
export const inputClass =
  "w-full rounded-control border border-ink-4/80 bg-raised px-3 py-2 text-body text-ink placeholder:text-ink-4 transition-[border-color,box-shadow] duration-150 focus:border-ember focus:ring-1 focus:ring-ember focus-visible:rounded-control! focus-visible:outline-none!";

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputClass, "h-10", props.className)} />;
}

/**
 * `bare` is for text edited in place inside a card: no box, and it grows with what's typed.
 * (There is no class merging in this project, so a variant is safer than overriding the box classes.)
 */
export function TextArea({ bare, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { bare?: boolean }) {
  if (bare) {
    return (
      <textarea
        rows={1}
        {...props}
        className={cx("block w-full resize-none bg-transparent text-body text-ink placeholder:text-ink-4 [field-sizing:content] focus:outline-none", props.className)}
      />
    );
  }
  const ownHeight = /(^|\s)min-h-/.test(props.className ?? "");
  return <textarea {...props} className={cx(inputClass, !ownHeight && "min-h-24", "resize-y leading-[1.45]", props.className)} />;
}

/* ---------- small pieces ---------- */

export function SampleTag({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex h-5 items-center rounded-full border border-hairline px-1.5 text-[11px] font-medium text-ink-3", className)} title="Sample data made for the demo">
      Sample
    </span>
  );
}

export function EmptyState({ title, titleAs: Title = "p", children, action, icon, className }: { title: string; titleAs?: "p" | "h1"; children?: React.ReactNode; action?: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  return (
    <div className={cx("rounded-card border border-dashed border-line px-6 py-10 text-center", className)}>
      {icon ? <div className="mb-3 flex justify-center text-ink-3">{icon}</div> : null}
      <Title className="text-heading font-medium text-ink">{title}</Title>
      {children ? <div className="mx-auto mt-1 max-w-[440px] text-ink-2">{children}</div> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cx("h-px w-full bg-hairline", className)} />;
}

export function Stat({ value, label, className }: { value: React.ReactNode; label: string; className?: string }) {
  return (
    <div className={className}>
      <p className="text-title font-semibold tabular-nums tracking-[-0.02em] text-ink">{value}</p>
      <p className="text-small text-ink-2">{label}</p>
    </div>
  );
}

/* ---------- words ---------- */

const STAGE_WORD: Record<string, string> = { pre_seed: "Pre-seed", seed: "Seed", series_a: "Series A", series_b: "Series B", growth: "Growth" };
export const stageWord = (s: string) => STAGE_WORD[s] ?? s;
export const roleTypeWord = (t: string) => (t === "internship" ? "Internship" : "Full-time");

export function plural(n: number, one: string, many?: string) {
  return `${n} ${n === 1 ? one : many ?? one + "s"}`;
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  if (d < 14) return `${d} ${d === 1 ? "day" : "days"} ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
