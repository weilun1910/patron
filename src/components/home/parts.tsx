"use client";

/** Pieces every chapter of the homepage shares: the numbered header, the sample panel and the handoff between steps. */
import { type RefObject, useRef } from "react";
import Link from "next/link";
import { motion, useInView, useScroll, useTransform } from "motion/react";
import type { FitLevel } from "@/core/types";
import { type IconComponent, IconArrowRight, IconBuilding, IconPerson, IconRefresh } from "../icons";
import { demoEntry } from "../demo-entry";
import { LogoMark } from "../logo-mark";
import { InfoTip } from "../kit/info-tip";
import { cx, LEVEL_WORD, SampleTag } from "../ui";
import { arrive } from "../ui-client";
import { type Replay, useCalm } from "./motion";

export type Who = "student" | "patron" | "founder";

const WHO_WORD: Record<Who, string> = { student: "Student", patron: "Patron", founder: "Founder" };

/** Whose turn it is. The story passes between three parties, so each chapter says who is acting. */
export function RoleTag({ who }: { who: Who }) {
  return (
    <span data-role-tag className="inline-flex items-center gap-1.5 text-small font-medium text-ink-3">
      {who === "student" ? <IconPerson className="size-4" /> : who === "founder" ? <IconBuilding className="size-4" /> : <LogoMark className="size-4" />}
      {WHO_WORD[who]}
    </span>
  );
}

/** The step number. It sits on the thread and fills in as the chapter reaches the middle of the window. */
function Badge({ n, target }: { n: number; target: RefObject<HTMLElement | null> }) {
  const calm = useCalm();
  const { scrollYProgress } = useScroll({ target, offset: ["start 0.66", "start 0.52"] });
  // Switch the numeral and its fill together so they never fade through the same grey.
  // A page can give the numeral its own colours (home.css, "Mineral paper"). Without them it is the copper disc.
  const backgroundColor = useTransform(scrollYProgress, (p) => p < 0.5 ? "var(--hv2-num-rest, var(--color-paper))" : "var(--hv2-num-fill, var(--color-copper))");
  const color = useTransform(scrollYProgress, (p) => p < 0.5 ? "var(--color-ink-3)" : "var(--hv2-num-ink, var(--color-paper))");
  const borderColor = useTransform(scrollYProgress, (p) => p < 0.5 ? "var(--color-line)" : "var(--hv2-num-edge, var(--color-copper))");
  const shape = "grid size-8 shrink-0 place-items-center rounded-full border text-small font-semibold tabular-nums";
  // With less motion asked for, every badge is simply filled. A separate element, so no scroll-driven colour is left on it.
  if (calm) {
    return (
      <span aria-hidden data-num="lit" className={cx(shape, "border-copper bg-copper text-paper")}>
        {n}
      </span>
    );
  }
  return (
    <motion.span aria-hidden style={{ backgroundColor, color, borderColor }} className={cx(shape, "border-line bg-paper text-ink-3")}>
      {n}
    </motion.span>
  );
}

/** Number, whose turn it is, a heading on the left and one paragraph on the right. The heading is an h3 under the journey's h2. */
export function ChapterHead({ n, who, title, children, target }: { n: number; who: Who; title: string; children: React.ReactNode; target: RefObject<HTMLElement | null> }) {
  return (
    <header className="relative">
      <div className="flex items-center gap-2.5">
        <span className="md:absolute md:-left-16 md:-top-1.5">
          <Badge n={n} target={target} />
        </span>
        <RoleTag who={who} />
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <h3 className="max-w-[24ch] text-balance text-[1.625rem] font-semibold leading-[2rem] tracking-[-0.012em] text-ink sm:text-title">
          <span className="sr-only">Step {n}. </span>
          {title}
        </h3>
        <p className="max-w-[54ch] text-body text-ink-2 lg:pt-1.5">{children}</p>
      </div>
    </header>
  );
}

export function Chapter({ n, who, title, lead, children }: { n: number; who: Who; title: string; lead: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <section ref={ref} data-step={n} data-who={who} className="relative">
      <ChapterHead n={n} who={who} title={title} target={ref}>
        {lead}
      </ChapterHead>
      <div className="mt-8">{children}</div>
    </section>
  );
}

/**
 * The frame around every piece of sample product. The caption says whose screen it is.
 *
 * A panel that plays something passes `replay`. The button for it sits in the same corner of every panel, and
 * pressing it plays the contents again from the top: they leave, come back the way the panel first arrived, and
 * the step's own beats start over. Only the contents are swapped. The frame and its header stay where they are,
 * so the button is still under the pointer or the focus.
 */
export function Panel({ caption, info, action, children, className, flush, replay }: { caption: string; info?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean; replay?: Replay & { done: boolean } }) {
  return (
    <div data-panel className={cx("day rounded-[14px] border border-hairline bg-sunken/45", className)}>
      <div className="flex min-h-11 items-center gap-2 border-b border-hairline px-4 sm:px-5">
        <span className="min-w-0 truncate text-label font-medium text-ink-2">{caption}</span>
        {info && <InfoTip label={`About ${caption}`}>{info}</InfoTip>}
        <SampleTag className="shrink-0" />
        {action || replay ? (
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {action}
            {/* Pulled into the padding so the icon, not its target, lines up with the panel's edge. */}
            {replay ? <ReplayButton shown={replay.done && !replay.leaving} onClick={replay.again} className="-mr-2" /> : null}
          </span>
        ) : null}
      </div>
      <div key={replay?.run ?? 0} className={cx(!flush && "p-4 sm:p-6", replay?.leaving ? "hv2-leave" : replay && replay.run > 0 ? "hv2-again" : false) || undefined}>
        {children}
      </div>
    </div>
  );
}

/**
 * Plays a piece again from the top. By default it shows once the piece has finished playing, and it stays hidden
 * for a visitor who asked for less motion, because then nothing played. The icon is 14px in a 32px target.
 */
export function ReplayButton({ shown, onClick, className, strong, calmToo }: { shown: boolean; onClick: () => void; className?: string; /** A step darker, for the glass over the film. */ strong?: boolean; /** Keeps replay available for visitors who prefer less motion. */ calmToo?: boolean }) {
  const calm = useCalm();
  if (calm && !calmToo) return null;
  return (
    <button type="button" aria-label="Replay" title="Replay" data-shown={shown} onClick={onClick} className={cx("hv2-replay grid size-8 shrink-0 place-items-center rounded-full hover:bg-sunken hover:text-ink", strong ? "text-ink-2" : "text-ink-3", className)}>
      <IconRefresh className="size-3.5" />
    </button>
  );
}

/** What one step passes to the next. It rides on the thread between two chapters. */
export function Handoff({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 1, margin: "0px 0px -18% 0px" });
  return (
    <div ref={ref} className="py-12 md:py-16">
      <motion.p
        initial={false}
        animate={seen ? { opacity: 1, y: 0 } : { opacity: 0, y: -10 }}
        transition={arrive}
        className="relative inline-flex min-h-8 max-w-full items-center gap-2 rounded-full border border-hairline bg-surface py-1.5 pl-[9px] pr-3.5 text-small text-ink-2 md:-ml-16"
      >
        <IconArrowRight className="size-3.5 rotate-90 text-ink-3" />
        <span>{children}</span>
      </motion.p>
    </div>
  );
}

/** A level bar whose segments fill one after another, the way the judge settles on a level. */
export function FillLevel({ level, shown, delay = 0 }: { level: FitLevel; shown: boolean; delay?: number }) {
  return (
    <span className="inline-flex items-center gap-[3px]" role="img" aria-label={LEVEL_WORD[level]}>
      {[1, 2, 3].map((i) => (
        <span key={i} className="relative h-1.5 w-5 overflow-hidden rounded-full bg-hairline">
          {i <= level ? (
            <motion.span
              className={cx("absolute inset-0 origin-left rounded-full", level === 1 ? "bg-ink-4" : "bg-moss")}
              initial={false}
              animate={{ scaleX: shown ? 1 : 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1], delay: shown ? delay + (i - 1) * 0.14 : 0 }}
            />
          ) : null}
        </span>
      ))}
    </span>
  );
}

/**
 * Puts back what a visitor changed in a panel. It says so in full where there is room, and in one word on a phone.
 * It has an outline so it reads as its own button beside the replay icon, which never undoes anything.
 */
export function Reset({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-7 items-center rounded-full border border-hairline px-2.5 text-label font-medium text-ink-3 transition-colors hover:border-line hover:text-ink">
      <span className="sm:hidden">Reset</span>
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

/** Keep each shortcut directly below the corresponding setup, including on a phone. */
export function DemoDoors({ film = false }: { film?: boolean }) {
  const choices = [
    {
      setup: demoEntry.studentSetup,
      title: "Try student setup",
      mobileTitle: "Student setup",
      icon: IconPerson,
      line: "Choose which of Maya’s projects to share and build her profile.",
      sample: demoEntry.work,
      label: "Open Maya’s sample profile",
      short: "Maya’s profile",
    },
    {
      setup: demoEntry.startupSetup,
      title: "Try startup setup",
      mobileTitle: "Startup setup",
      icon: IconBuilding,
      line: "Review a job post and decide what students need to show to make the shortlist.",
      sample: demoEntry.shortlist,
      label: "Open the sample shortlist",
      short: "Sample shortlist",
    },
  ];
  return (
    <nav aria-label="Try the demo without an account" className={cx("grid gap-2.5 sm:grid-cols-2 sm:gap-3", film && "grid-cols-2")}>
      {choices.map(({ setup, title, mobileTitle, icon, line, sample, label, short }) => (
        <div key={setup} className="grid grid-rows-[1fr_auto] gap-1">
          <Door href={setup} title={title} mobileTitle={film ? mobileTitle : undefined} icon={icon} line={line} className={film ? "hv2-glass-door" : undefined} />
          <Link
            href={sample}
            aria-label={label}
            className={cx("inline-flex min-h-11 items-center justify-center gap-1 text-[14px] font-medium text-paper underline decoration-paper/45 underline-offset-[3px] hover:decoration-paper sm:min-h-9 sm:justify-start sm:text-small", film && "hv2-on-film")}
          >
            {film ? <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></> : label}
            <IconArrowRight className="size-3.5 shrink-0" />
          </Link>
        </div>
      ))}
    </nav>
  );
}

/** A way into one side of the app. */
export function Door({ href, title, mobileTitle, line, icon: Icon, className }: { href: string; title: string; mobileTitle?: string; line: string; icon?: IconComponent; className?: string }) {
  return (
    <Link href={href} className={cx("group block rounded-card border border-line bg-raised p-4 transition-colors hover:border-ember", className)}>
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
          {Icon ? <Icon className="size-4 shrink-0 text-ink-2" /> : null}
          {mobileTitle ? (
            <>
              <span className="max-sm:sr-only">{title}</span>
              <span aria-hidden className="whitespace-nowrap sm:hidden">{mobileTitle}</span>
            </>
          ) : title}
        </span>
        <IconArrowRight className="size-4 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ember" />
      </span>
      <span className="mt-1 block text-small text-ink-2">{line}</span>
    </Link>
  );
}
