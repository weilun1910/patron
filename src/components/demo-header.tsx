"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { DEMO_PEOPLE, type DemoPerson } from "./demo/graph";
import { studentEntry } from "./demo/links";
import { waitingOnMaya, type DemoState } from "./demo/state";
import { useDemoState } from "./demo/store";
import { MotionConfig, motion } from "motion/react";
import { STARTUP } from "./home/sample";
import { LogoMark } from "./logo-mark";
import { Avatar, StartupLogo } from "./faces";
import { IconArrowLeft, IconChevronsUpDown } from "./icons";
import { Popover, settle } from "./ui-client";
import { cx } from "./ui";

const roles = [
  { id: "student", label: "Student", short: "Student" },
  { id: "startup", label: "Startup", short: "Startup" },
  { id: "ocs", label: "Yale OCS", short: "OCS" },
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
  const active = roles.find((role) => path === `/demo/${role.id}`);
  const tone = path === "/demo" ? "page" : "night";
  const waiting = waitingOnMaya(state).length;
  return <MotionConfig reducedMotion="user">
    <header data-tone={tone} className={cx("sticky top-0 z-30 border-b backdrop-blur-md", tone === "page" ? "border-hairline bg-paper/85" : "night border-hairline bg-night")}>
      <div className={cx("mx-auto flex max-w-[1200px] items-center justify-between sm:h-14 sm:gap-3 sm:px-6 sm:py-0 lg:gap-6", active ? "h-[52px] px-3 min-[375px]:px-4" : "h-[67px] px-6")}>
        <Link href="/demo" aria-label="Patron demo home" className={cx("flex items-center gap-2", active && "max-sm:-mx-2 max-sm:size-10 max-sm:justify-center")}>
          <LogoMark className="size-6 shrink-0" />
          <span className={cx("text-[19px] font-semibold tracking-[-0.01em] text-ink sm:text-[17px] sm:lowercase", active && "max-sm:hidden")}>Patron</span>
        </Link>
        <div className={active ? "contents" : "hidden sm:contents"}>
          <nav aria-label="Demo roles" className="flex items-center rounded-full bg-sunken p-0.5">
            {roles.map((role) => {
              const count = role.id === "student" ? waiting : 0;
              return <Link key={role.id} href={role.id === "student" ? studentEntry(state, person) : `/demo/${role.id}?person=${person}`} aria-current={active?.id === role.id ? "page" : undefined}
                className={cx("relative flex h-10 min-w-10 items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 text-small font-medium transition-colors min-[375px]:px-2.5 sm:h-8 sm:gap-1.5 sm:px-2 md:px-3.5", active?.id === role.id ? "text-copper" : "text-ink-3 hover:text-ink-2")}>
                {active?.id === role.id && <motion.span layoutId="demo-active-role" className="absolute inset-0 rounded-full bg-raised shadow-lift" transition={settle} />}
                <span className="relative sm:hidden">{role.short}</span><span className="relative hidden sm:inline">{role.label}</span>
                {count ? <span className="relative grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[11px] font-semibold text-on-ink">
                  {count}<span className="sr-only"> intro {count === 1 ? "request" : "requests"} waiting for the student</span>
                </span> : null}
              </Link>;
            })}
          </nav>
          <div className="hidden min-w-0 flex-1 sm:block" />
          {active && active.id !== "ocs" && <div className="hidden sm:block"><DemoViewer role={active.id} state={state} person={person} /></div>}
        </div>
        <Link href="/" className={cx("inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-line py-1.5 font-medium text-ink hover:bg-sunken focus-visible:rounded-full! sm:px-3 sm:text-small", active ? "px-2 text-small max-sm:min-h-10 min-[375px]:px-3" : "px-4 text-[14px]")}>
          <IconArrowLeft className="hidden size-4 md:block" />
          <span className="md:hidden">Sign in</span>
          <span className="hidden md:inline">Back to sign-in</span>
        </Link>
      </div>
    </header>
    {tone === "night" && <div aria-hidden data-rise="bar" className="bg-night"><div className="h-7 rounded-t-sheet bg-paper" /></div>}
  </MotionConfig>;
}

/** On phones the name above the tabs doubles as the profile switch. Both placements use the same menu. */
export function DemoViewer({ role, person, state, mobile = false }: { role: "student" | "startup"; person: DemoPerson; state: DemoState; mobile?: boolean }) {
  if (role === "startup") {
    return (
      <div className="flex items-center gap-2 text-ink">
        {!mobile && <span className="hidden text-small text-ink-3 lg:inline">Sample startup</span>}
        <StartupLogo name={STARTUP.name} size={mobile ? 40 : 20} />
        <div>
          <p className={mobile ? "font-serif text-statement" : "text-small font-medium"}>{STARTUP.name}</p>
          {mobile && <p className="text-label text-ink-2 min-[360px]:text-small">{STARTUP.industry}</p>}
        </div>
      </div>
    );
  }

  const who = DEMO_PEOPLE.find((p) => p.id === person)!;
  const viewer = who.name;
  const waiting = waitingOnMaya(state).length;
  const waitingWords = waiting === 1 ? "1 request waiting" : `${waiting} requests waiting`;
  const mark = <Avatar name={viewer} photo={person === "omar" ? "/people/1fiw3bxo.jpg" : null} size={mobile ? 40 : 20} />;
  return (
    <MotionConfig reducedMotion="user">
      <Popover width={260} align={mobile ? "left" : "right"}
        trigger={(open) => mobile ? (
          <button type="button" aria-expanded={open} className="flex min-h-11 items-center gap-2 rounded-control text-left text-ink">
            <span className="sr-only">Viewing as</span>
            {mark}
            <span>
              <span className="flex items-center gap-1.5 font-serif text-statement">{viewer}<IconChevronsUpDown className="size-4 text-ink-3" /></span>
              <span className="block text-label text-ink-2 min-[360px]:text-small">{who.major}, class of {who.year}</span>
            </span>
          </button>
        ) : (
          <div className={cx("relative flex h-9 items-center gap-2 rounded-full border bg-raised px-3 text-small", open ? "border-ink-3" : "border-line hover:border-ink-3")}>
            <span aria-hidden className="hidden text-ink-3 lg:inline">Viewing as</span>
            {mark}
            <button type="button" aria-label={`Viewing as ${viewer}`} aria-expanded={open} className="flex items-center gap-2 font-medium text-ink after:absolute after:inset-0 after:rounded-full">
              <span className="md:hidden">{viewer.split(" ")[0]}</span>
              <span className="hidden max-w-[120px] truncate md:inline">{viewer}</span>
              <IconChevronsUpDown className="size-3.5 text-ink-3" />
            </button>
          </div>
        )}>
        {(close) => <div className="px-2 py-2">
          <p className="px-2 pb-1 text-label font-medium text-ink-3">Students</p>
          {DEMO_PEOPLE.map((p) => <Link key={p.id} href={p.id === "maya" && waiting ? studentEntry(state, "maya") : `/demo/student?person=${p.id}`} onClick={close}
            aria-current={p.id === person ? "true" : undefined}
            className={cx("flex items-center justify-between gap-3 max-sm:min-h-11 rounded-control px-3 py-2 text-small font-medium", p.id === person ? "bg-ember-soft text-ember-ink" : "text-ink hover:bg-sunken")}>
            <span>{p.name}</span>
            {p.id === "maya" && waiting ? <span className="text-label font-medium">{waitingWords}</span> : null}
          </Link>)}
        </div>}
      </Popover>
    </MotionConfig>
  );
}
