"use client";

/**
 * A student's photo behind a dark disc that lifts with the redaction bars, for the cards where a name is revealed
 * (src/components/ui-client.tsx, Reveal). While locked, the disc is all there is: give it no photo before the student
 * approves, so nothing about them is in the page.
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Avatar, faceBox, type FaceSize } from "./faces";
import { arrive, settle } from "./ui-client";
import { cx } from "./ui";

export function RevealFace({ locked, name, photo, size = 40, delay = 0 }: { locked: boolean; name: string; photo?: string | null; size?: FaceSize; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <span className={cx("relative grid shrink-0", faceBox(size))}>
      <AnimatePresence mode="wait" initial={false}>
        {locked ? (
          <motion.span key="disc" aria-hidden className="col-start-1 row-start-1 block rounded-full bg-ink" exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }} transition={{ ...settle, delay }} />
        ) : (
          <motion.span key="face" className="col-start-1 row-start-1 grid" initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...arrive, delay }}>
            <Avatar name={name} photo={photo} size={size} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
