"use client";

/**
 * The top of the long homepage. The picture on the right is the whole idea in one move: a sentence from a
 * student's own README becomes a reason on a card that has no name on it.
 */
import Link from "next/link";
import { motion, MotionConfig } from "motion/react";
import { IconArrowRight, IconCheck, IconDocument } from "../icons";
import { Pill, Redacted, SampleTag, TrustChip } from "../ui";
import { arrive } from "../ui-client";
import { useCalm, useSequence } from "./motion";
import { Door, FillLevel } from "./parts";

const BEATS = [500, 800, 500, 450] as const;

export function Hero() {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-12 pb-4 pt-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:pt-14">
      <div>
        <h1 className="font-serif text-[2.5rem] leading-[2.875rem] tracking-[-0.015em] text-ink sm:text-display">Get hired for the work you&apos;ve already done.</h1>
        <p className="mt-5 max-w-[50ch] text-heading font-normal leading-relaxed text-ink-2">
          Patron matches Yale juniors and seniors with small startups. A founder sees evidence from your real work before they see your name, and you decide whether they ever get it.
        </p>
        <div className="mt-8 grid max-w-[560px] gap-3 sm:grid-cols-2">
          <Door href="/student" title="I'm a student" line="Link your work once. Decide who gets to meet you." />
          <Door href="/startup" title="I'm hiring" line="Paste a job post. See up to three students whose work fits the role." />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          <a href="#how" className="inline-flex items-center gap-1 text-small font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
            See how it works, step by step
            <IconArrowRight className="size-3.5 rotate-90" />
          </a>
          <Link href="/ocs" className="inline-flex items-center gap-1 text-small font-medium text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">
            Yale career office dashboard
            <IconArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>
      <MotionConfig reducedMotion="user">
        <HeroPicture />
      </MotionConfig>
    </section>
  );
}

function HeroPicture() {
  const calm = useCalm();
  const step = useSequence(true, BEATS, calm);
  return (
    <div className="mx-auto w-full max-w-[540px]">
      <div className="rounded-card border border-hairline bg-surface px-4 py-3.5">
        <div className="flex items-center gap-2">
          <IconDocument className="size-3.5 text-ink-3" />
          <span className="min-w-0 truncate font-mono text-[11px] text-ink-3">clinic-scheduler/README.md</span>
          <span className="flex-1" />
          <span className="shrink-0 whitespace-nowrap text-label text-ink-3">What a student wrote</span>
        </div>
        <p className="mt-2.5 font-mono text-[12px] leading-[1.75] text-ink-3">
          <span className="hv2-mark" data-on={step >= 1}>
            Three clinics have run every shift on it since September 2025.
          </span>{" "}
          It handled 4,100 patient visits in its first year.
        </p>
      </div>

      <div className="relative ml-8 flex h-14 items-center">
        <motion.span className="absolute inset-y-0 left-0 w-px origin-top bg-ember" initial={false} animate={{ scaleY: step >= 2 ? 1 : 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />
        <motion.span className="pl-4 text-label text-ink-3" initial={false} animate={{ opacity: step >= 2 ? 1 : 0 }} transition={{ duration: 0.3, delay: step >= 2 ? 0.2 : 0 }}>
          Patron keeps the exact words and leaves the name off
        </motion.span>
      </div>

      <motion.div className="rounded-card border border-hairline bg-surface p-5 shadow-lift" initial={false} animate={step >= 3 ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }} transition={arrive}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-label font-medium text-ink-3">Candidate A</p>
          <span className="flex items-center gap-2">
            <span className="whitespace-nowrap text-label text-ink-3">What a founder sees</span>
            <SampleTag />
          </span>
        </div>
        <div className="mt-1.5 text-heading font-semibold">
          <Redacted width={150} label="Hidden until the student says yes" />
        </div>
        <div className="mt-4 flex gap-2.5">
          <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-moss-soft text-moss-ink">
            <IconCheck className="size-2.5" strokeWidth={2.6} />
          </span>
          <p className="text-small font-medium text-ink">Built and launched a scheduling tool that three clinics have run every shift on for more than a year.</p>
        </div>
        <div className="ml-[26px] mt-2 rounded-control bg-sunken/70 px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <TrustChip trust="verified" short />
            <span className="whitespace-nowrap text-label text-ink-3">GitHub repo</span>
            <span className="flex-1" />
            <span className="text-label">
              <Redacted width={70} label="Hidden until the student says yes" />
            </span>
          </div>
          <p className="mt-1.5 text-small text-ink-2">A TypeScript repo with 300+ commits over a year, most of them the candidate&apos;s.</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3.5">
          <span className="flex items-center gap-2.5">
            <FillLevel level={3} shown={step >= 4} />
            <span className="text-label font-medium text-moss-ink">Strong on the top requirement</span>
          </span>
          <Pill>Name hidden</Pill>
        </div>
      </motion.div>
    </div>
  );
}
