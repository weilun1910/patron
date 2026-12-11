"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconInfo } from "../icons";
import { fade } from "../ui-client";

/** Closes whichever tip is open, so only one is ever open at a time. */
let closeOpen: (() => void) | null = null;

/**
 * A faint (i) beside a heading that holds one or two sentences on what a section is or how to read it. It opens on
 * hover and on keyboard focus, toggles on a tap, and closes on Esc. The bubble is drawn on the body, so a panel that
 * clips its contents can't cut it off, and screen readers get the same words from a hidden description.
 */
export function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const button = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hovered = useRef<Element | null>(null);
  const pointerType = useRef("");

  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      if (!button.current || !bubble.current) return;
      const anchor = button.current.getBoundingClientRect();
      // Scrolled out of sight: close, rather than leave the bubble pinned to the edge of the window.
      if (anchor.bottom < 0 || anchor.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const { width, height } = bubble.current.getBoundingClientRect();
      const gap = 8;
      const right = document.documentElement.clientWidth - width - gap;
      const bottom = window.innerHeight - height - gap;
      const top = anchor.bottom + gap <= bottom ? anchor.bottom + gap : anchor.top - height - gap;
      bubble.current.style.left = `${Math.max(gap, Math.min(anchor.left, right))}px`;
      bubble.current.style.top = `${Math.max(gap, Math.min(top, bottom))}px`;
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, children]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    if (closeOpen && closeOpen !== close) closeOpen();
    closeOpen = close;
    return () => {
      if (closeOpen === close) closeOpen = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    }
    function onDown(event: PointerEvent) {
      if (button.current && !event.composedPath().includes(button.current)) setOpen(false);
    }
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [open]);

  function enter(event: React.PointerEvent) {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    hovered.current = event.currentTarget;
    clearTimeout(timer.current);
    setOpen(true);
  }
  function leave(event: React.PointerEvent) {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    hovered.current = null;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!button.current?.matches(":focus-visible")) setOpen(false);
    }, 120);
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-describedby={id}
        data-open={open || undefined}
        className="-my-1 grid size-6 shrink-0 place-items-center rounded-full text-ink-4 hover:text-ink-2 focus-visible:text-ink-2 data-open:text-ink-2"
        onPointerEnter={enter}
        onPointerLeave={leave}
        onPointerDown={(event) => { pointerType.current = event.pointerType; }}
        onPointerCancel={() => { pointerType.current = ""; }}
        onFocus={(event) => {
          if (pointerType.current !== "touch" && event.currentTarget.matches(":focus-visible")) setOpen(true);
        }}
        onBlur={() => {
          if (!hovered.current?.isConnected) setOpen(false);
        }}
        onClick={(event) => {
          event.stopPropagation();
          clearTimeout(timer.current);
          if (event.detail === 0 || pointerType.current === "touch") setOpen((wasOpen) => !wasOpen);
          else setOpen(true);
          pointerType.current = "";
        }}
      >
        <IconInfo className="size-3.5" />
      </button>
      <span id={id} role="tooltip" className="sr-only">{children}</span>
      {open && createPortal(
        <motion.div
          ref={bubble}
          aria-hidden="true"
          className="day fixed left-0 top-0 z-[60] w-max max-w-[min(18rem,calc(100vw-16px))] rounded-card border border-hairline bg-raised px-3 py-2 text-pretty text-small text-ink-2 shadow-float"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={reduce ? { duration: 0 } : fade}
          onPointerEnter={enter}
          onPointerLeave={leave}
        >
          {children}
        </motion.div>,
        document.body,
      )}
    </>
  );
}
