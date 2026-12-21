"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { DEMO_PEOPLE } from "./demo/graph";
import { studentEntry } from "./demo/links";
import { waitingOnMaya } from "./demo/state";
import { useDemoState } from "./demo/store";
import { motion } from "motion/react";
import { LogoMark } from "./logo-mark";
import { Avatar, StartupLogo } from "./faces";
import { IconArrowLeft, IconChevronsUpDown } from "./icons";
import { Popover, settle } from "./ui-client";
import { cx } from "./ui";

const roles = [
  { id: "student", label: "Student", short: "Student", name: "Maya Ferreira" },
  { id: "startup", label: "Startup", short: "Startup", name: "Patron" },
  { id: "ocs", label: "Yale OCS", short: "OCS", name: "Yale OCS" },
] as const;

/**
 * The demo's role switcher stays inside the sample experience. It opens on Maya, the student a founder can reach.
 * While a request is waiting on her, the Student switch carries a count and opens her intros directly.
 */
export function DemoHeader() {
  const path = usePathname();
  const params = useSearchParams();
  const state = useDemoState();
  const person = params.get("person") === "omar" ? "omar" : "maya";
  const name = DEMO_PEOPLE.find((p) => p.id === person)!.name;
  const active = roles.find((role) => path === `/demo/${role.id}`);
  const tone = path === "/demo" ? "page" : "night";
  const viewer = active?.id === "student" ? name : active?.name;
  const waiting = waitingOnMaya(state).length;
  const waitingWords = waiting === 1 ? "1 request waiting" : `${waiting} requests waiting`;
  return <>
    <header data-tone={tone} className={cx("sticky top-0 z-30 border-b backdrop-blur-md", tone === "page" ? "border-hairline bg-paper/85" : "night border-hairline bg-night")}>
      <div className={cx("mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 sm:h-14 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-0 lg:gap-6", active ? "px-4 py-2 min-[375px]:px-6" : "h-[67px] px-6")}>
        <Link href="/demo" aria-label="Patron demo home" className="order-1 flex items-center gap-2 sm:order-none">
          <LogoMark className="size-6 shrink-0" />
          <span className="text-[19px] font-semibold tracking-[-0.01em] text-ink sm:text-[17px] sm:lowercase">Patron</span>
        </Link>
        <div className={cx("order-3 w-full items-center justify-between gap-2 sm:contents", active ? "flex" : "hidden")}>
          <nav aria-label="Demo roles" className="flex h-9 items-center rounded-full bg-sunken p-0.5">
            {roles.map((role) => {
              const count = role.id === "student" ? waiting : 0;
              return <Link key={role.id} href={role.id === "student" ? studentEntry(state, person) : `/demo/${role.id}?person=${person}`} aria-current={active?.id === role.id ? "page" : undefined}
                className={cx("relative flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-small font-medium transition-colors md:px-3.5", active?.id === role.id ? "text-copper" : "text-ink-3 hover:text-ink-2")}>
                {active?.id === role.id && <motion.span layoutId="demo-active-role" className="absolute inset-0 rounded-full bg-raised shadow-lift" transition={settle} />}
                <span className="relative sm:hidden">{role.short}</span><span className="relative hidden sm:inline">{role.label}</span>
                {count ? <span className="relative grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[11px] font-semibold text-on-ink">
                  {count}<span className="sr-only"> intro {count === 1 ? "request" : "requests"} waiting for the student</span>
                </span> : null}
              </Link>;
            })}
          </nav>
          <div className="hidden min-w-0 flex-1 sm:block" />
          {active && active.id !== "ocs" && <div><Popover width={260}
            trigger={(open) => <button type="button" aria-label={`Viewing as ${viewer}`} aria-expanded={open} className={cx("flex h-9 items-center gap-1.5 rounded-full border bg-raised px-2 text-small sm:gap-2 sm:px-3", open ? "border-ink-3" : "border-line hover:border-ink-3")}>
              <span className="hidden text-ink-3 lg:inline">Viewing as</span>
              {active.id === "student" ? <Avatar name={name} photo={person === "omar" ? "/people/1fiw3bxo.jpg" : null} size={20} /> : <StartupLogo name={active.name} size={20} />}
              <span className="hidden font-medium text-ink min-[375px]:inline md:hidden">{viewer?.split(" ")[0]}</span>
              <span className="hidden max-w-[120px] truncate font-medium text-ink md:inline">{viewer}</span>
              <IconChevronsUpDown className="size-3.5 text-ink-3" />
            </button>}>
            {(close) => <div className="px-2 py-2">
              <p className="px-2 pb-1 text-label font-medium text-ink-3">{active.id === "student" ? "Students" : "Startups"}</p>
              {active.id === "student" ? DEMO_PEOPLE.map((p) => <Link key={p.id} href={p.id === "maya" && waiting ? studentEntry(state, "maya") : `/demo/student?person=${p.id}`} onClick={close}
                aria-current={p.id === person ? "true" : undefined}
                className={cx("flex items-center justify-between gap-3 rounded-control px-3 py-2 text-small font-medium", p.id === person ? "bg-ember-soft text-ember-ink" : "text-ink hover:bg-sunken")}>
                <span>{p.name}</span>
                {p.id === "maya" && waiting ? <span className="text-label font-medium">{waitingWords}</span> : null}
              </Link>)
                : <button type="button" onClick={close} className="w-full rounded-control bg-ember-soft px-3 py-2 text-left text-small font-medium text-ember-ink">{active.name}</button>}
            </div>}
          </Popover></div>}
        </div>
        <Link href="/" className="order-2 inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-4 py-1.5 text-[14px] font-medium text-ink hover:bg-sunken focus-visible:rounded-full! sm:order-none sm:px-3 sm:text-small">
          <IconArrowLeft className="hidden size-4 md:block" />
          <span className="md:hidden">Sign in</span>
          <span className="hidden md:inline">Back to sign-in</span>
        </Link>
      </div>
    </header>
    {tone === "night" && <div aria-hidden data-rise="bar" className="bg-night"><div className="h-7 rounded-t-sheet bg-paper" /></div>}
  </>;
}
