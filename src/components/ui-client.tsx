"use client";

/**
 * The parts of the kit that move or hold state.
 * Motion rules (see the Figma design guide): Settle for things that change state, Arrive for things
 * that enter, Fade for the rest. Nothing loops while idle.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { IconAlert, IconClose, IconLock } from "./icons";
import { cx } from "./ui";

export const settle = { type: "spring", stiffness: 320, damping: 32 } as const;
export const arrive = { type: "spring", stiffness: 220, damping: 26 } as const;
export const fade = { duration: 0.18, ease: "easeOut" } as const;
/** For what is leaving when something else takes its place. Quick, so the new thing isn't kept waiting behind a blank. */
export const leave = { duration: 0.12, ease: "easeIn" } as const;

/** Children arrive one after another, 40 ms apart. */
export const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.04 } } } as const;
export const rise = { hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: arrive } } as const;

/* ---------- running server actions ---------- */

/**
 * Runs a server action, then refreshes the page's data. Returns [run, pending, error].
 * Every mutation in the app goes through this so buttons disable and errors surface the same way.
 */
export function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    <T,>(fn: () => Promise<T>, after?: (value: T) => void) => {
      setError(null);
      start(async () => {
        try {
          const value = await fn();
          after?.(value);
          router.refresh();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
          // The server said no, usually because something changed since this page loaded: show what is true now.
          router.refresh();
        }
      });
    },
    [router],
  );
  return [run, pending, error] as const;
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p className="mt-2 flex items-start gap-2 rounded-control bg-rust-soft px-3 py-2 text-small text-rust">
      <IconAlert className="mt-[3px] size-3.5" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/* ---------- toggle ---------- */

export function Toggle({ on, onChange, label, description, disabled, size = "md" }: {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  size?: "sm" | "md" | "graph";
}) {
  const w = size === "md" ? 36 : 30;
  const h = size === "md" ? 22 : 18;
  const knob = h - 4;
  const descriptionId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-describedby={description ? descriptionId : undefined}
      title={description ?? label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!on);
      }}
      className={cx(
        "relative shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40",
        // Keep the small track and give it a 44px square target above the evidence button.
        size === "graph" && "z-20 after:absolute after:-inset-x-[7px] after:-inset-y-[13px]",
        on ? "bg-ember" : "bg-line",
      )}
      style={{ width: w, height: h }}
    >
      {description && <span hidden id={descriptionId}>{description}</span>}
      <motion.span
        className="absolute left-0.5 top-0.5 rounded-full bg-raised shadow-[0_1px_2px_rgb(32_33_37/0.25)]"
        style={{ width: knob, height: knob }}
        animate={{ x: on ? w - knob - 4 : 0 }}
        transition={settle}
      />
    </button>
  );
}

/* ---------- segmented control ---------- */

export function Segmented<T extends string>({ value, onChange, options, size = "md", label }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: React.ReactNode }>; size?: "sm" | "md" | "lg"; /** Names the group for a screen reader, like "Kind of source". */ label?: string }) {
  const group = useId();
  return (
    <div role="group" aria-label={label} className={cx("inline-flex rounded-full bg-sunken p-0.5", size === "lg" ? "h-11 max-sm:h-12" : size === "sm" ? "h-8" : "h-9")}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cx("relative rounded-full px-3 text-small font-medium transition-colors", size === "lg" && "grow", active ? "text-copper" : "text-ink-3 hover:text-ink-2")}
          >
            {active ? <motion.span layoutId={`seg-${group}`} className="absolute inset-0 rounded-full bg-raised shadow-lift" transition={settle} /> : null}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- sub navigation ---------- */

export function SubNav({ items }: { items: Array<{ href: string; label: string; short?: string; count?: number; exact?: boolean }> }) {
  const pathname = usePathname();
  const group = useId();
  const compact = items.some((it) => it.short);
  return (
    <nav className={cx("no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-hairline in-data-[nav-at=foot]:border-b-0", compact && "max-sm:-mx-1 max-sm:gap-x-3")}>
      {items.map((it) => {
        const active = it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={cx("relative -mb-px flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-small font-medium transition-colors in-data-[nav-at=foot]:mb-0 focus-visible:-outline-offset-2!", compact && "max-sm:h-11 max-sm:px-1", active ? "text-copper" : "text-ink-3 hover:text-ink-2")}
          >
            {it.short ? <><span className="sm:hidden">{it.short}</span><span className="hidden sm:inline">{it.label}</span></> : it.label}
            {it.count ? <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[11px] font-semibold text-on-ink">{it.count}</span> : null}
            {active ? <motion.span layoutId={`subnav-${group}`} className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-copper" transition={settle} /> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/* ---------- drawer ---------- */

/* A floating panel (the drawer, a popover) is always lit: `day` keeps it white when it opens from a night band. */

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const noSubscribe = () => () => {};
/** False on the server and in the first pass after it, then true: a portal can only go to a body that exists. */
function useMounted(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/**
 * A panel that slides in from the right over everything else. It goes straight into <body>, so no stacking context
 * on the page (a sticky header, a band with `isolation: isolate`) can draw over it. While it is open it holds the
 * keyboard: focus moves to its Close button, Tab and Shift+Tab stay inside it, and Escape, the Close button or a
 * click outside it close it. Focus then goes back to whatever opened it.
 */
export function Drawer({ open, onClose, title, eyebrow, children, width = 460 }: { open: boolean; onClose: () => void; title: React.ReactNode; eyebrow?: React.ReactNode; children: React.ReactNode; width?: number }) {
  const mounted = useMounted();
  const panel = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const dismiss = useEffectEvent(() => onClose());

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // The panel is in the page by the next frame.
    const frame = requestAnimationFrame(() => close.current?.focus({ preventScroll: true }));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
        return;
      }
      const box = panel.current;
      if (e.key !== "Tab" || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (!box.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && at === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <>
          <motion.div key="scrim" aria-hidden className="fixed inset-0 z-40 bg-night/20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} onClick={onClose} />
          <motion.aside
            key="panel"
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="day quiet-scroll fixed bottom-3 right-3 top-3 z-50 flex max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-card border border-hairline bg-raised text-ink shadow-float"
            style={{ width }}
            initial={{ x: width + 24, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: width + 24, opacity: 0 }}
            transition={settle}
          >
            <header className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
              <div className="min-w-0">
                {eyebrow ? <p className="text-label font-medium text-ink-3">{eyebrow}</p> : null}
                <h2 id={titleId} className="text-heading font-semibold text-ink">
                  {title}
                </h2>
              </div>
              <button ref={close} type="button" onClick={onClose} aria-label="Close" className="-mr-1 grid size-10 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink sm:size-8">
                <IconClose className="size-4" />
              </button>
            </header>
            {/* Focusable, so the keyboard can reach it and scroll it even when it holds nothing else to focus. */}
            <div tabIndex={0} className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {children}
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/* ---------- popover menu ---------- */

export function Popover({ trigger, children, align = "right", width = 300 }: { trigger: (open: boolean) => React.ReactNode; children: (close: () => void) => React.ReactNode; align?: "left" | "right"; width?: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <div onClick={() => setOpen((o) => !o)}>{trigger(open)}</div>
      <AnimatePresence>
        {open ? (
          <motion.div
            className={cx("day quiet-scroll absolute top-[calc(100%+6px)] z-50 max-h-[70vh] overflow-y-auto rounded-card border border-hairline bg-raised p-1.5 shadow-float", align === "right" ? "right-0" : "left-0")}
            style={{ width, transformOrigin: align === "right" ? "top right" : "top left" }}
            initial={{ opacity: 0, scale: 0.97, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -2 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            {children(() => setOpen(false))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* ---------- the yes: a redaction bar that lifts ---------- */

/**
 * Shows a black bar while `locked`, then lifts it to show the real text.
 * Used wherever a founder's view changes after a student approves.
 */
export function Reveal({ locked, children, width = 120, delay = 0, className }: { locked: boolean; children: React.ReactNode; width?: number; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span className={cx("relative inline-flex items-center align-middle", className)}>
      <AnimatePresence mode="wait" initial={false}>
        {locked ? (
          <motion.span key="bar" className="inline-flex items-center gap-1.5" exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scaleY: 0.4 }} transition={{ ...settle, delay }}>
            <span className="inline-block h-[0.95em] rounded-[3px] bg-ink" style={{ width }} />
            <IconLock className="size-3 text-ink-3" />
          </motion.span>
        ) : (
          <motion.span key="text" initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...arrive, delay }}>
            {children}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/* ---------- tag input ---------- */

/** The tags with what is still being typed added, unless it is empty or already there. */
export function withTag(value: string[], typed: string): string[] {
  const t = typed.trim();
  return !t || value.some((v) => v.toLowerCase() === t.toLowerCase()) ? value : [...value, t];
}

/** `onTyping` hears the text that isn't a tag yet, so a form can count it as a change and save it. */
export function TagInput({ value, onChange, onTyping, placeholder, suggestions }: { value: string[]; onChange: (next: string[]) => void; onTyping?: (text: string) => void; placeholder?: string; suggestions?: string[] }) {
  const [draft, setText] = useState("");
  const setDraft = (text: string) => {
    setText(text);
    onTyping?.(text);
  };
  const add = (raw: string) => {
    const next = withTag(value, raw);
    if (next !== value) onChange(next);
    setDraft("");
  };
  const open = (suggestions ?? []).filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()));
  return (
    <div>
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-control border border-ink-4/80 bg-raised px-2 py-1.5 focus-within:border-ember">
        {value.map((v) => (
          <span key={v} className="inline-flex h-6 items-center gap-1 rounded-full bg-sunken pl-2.5 pr-1 text-small text-ink">
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="grid size-4 place-items-center rounded-full text-ink-3 hover:bg-line hover:text-ink">
              <IconClose className="size-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => add(draft)}
          placeholder={value.length ? "" : placeholder}
          className="min-w-[120px] flex-1 bg-transparent px-1 text-body outline-none placeholder:text-ink-4"
        />
      </div>
      {open.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {open.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="h-6 rounded-full border border-line bg-raised px-2.5 text-label text-ink-2 transition-colors hover:border-ink-3 hover:text-ink">
              {s}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- a line that says Patron is working ---------- */

export function Working({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-small text-ink-2", className)}>
      <span className="pulse-dot size-1.5 rounded-full bg-ember" />
      {children}
    </span>
  );
}
