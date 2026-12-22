"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { DEMO_PEOPLE, type DemoPerson } from "./demo/graph";
import { studentEntry } from "./demo/links";
import { isSampleCompany } from "./demo/company";
import { waitingOnMaya, type DemoState } from "./demo/state";
import { useDemoState } from "./demo/store";
import { MotionConfig } from "motion/react";
import { LogoMark } from "./logo-mark";
import { Avatar, StartupLogo } from "./faces";
import { IconArrowLeft, IconChevronsUpDown } from "./icons";
import { Popover } from "./ui-client";
import { cx } from "./ui";

const ROLES = ["student", "startup", "ocs"] as const;

/**
 * The demo's bar has no role tabs, so a new visitor starts from the choices on the demo's home page. Buttons in each
 * flow lead to the other side when it's that side's turn, and every dashboard links back to the demo home.
 */
export function DemoHeader() {
  const path = usePathname();
  const params = useSearchParams();
  const state = useDemoState();
  const person = params.get("person") === "omar" ? "omar" : "maya";
  const active = ROLES.find((role) => path === `/demo/${role}`);
  const tone = path === "/demo" ? "page" : "night";
  return <>
    <header data-tone={tone} className={cx("sticky top-0 z-30 border-b backdrop-blur-md", tone === "page" ? "border-hairline bg-paper/85" : "night border-hairline bg-night")}>
      <div className={cx("mx-auto flex max-w-[1200px] items-center sm:h-14 sm:gap-3 sm:px-6 sm:py-0 lg:gap-6", active ? "h-[52px] gap-2 px-3 min-[375px]:px-4" : "h-[67px] px-6")}>
        <Link href="/demo" aria-label="Patron demo home" className="mr-auto flex min-h-10 items-center gap-2">
          <LogoMark className="size-6 shrink-0" />
          <span className="text-[19px] font-semibold tracking-[-0.01em] text-ink sm:text-[17px] sm:lowercase">Patron</span>
        </Link>
        {active && active !== "ocs" && <div className="hidden sm:block"><DemoViewer role={active} state={state} person={person} /></div>}
        {active && <Link href="/demo" className="inline-flex min-h-10 items-center whitespace-nowrap px-2 text-small font-medium text-ink-2 hover:text-ink sm:hidden">Demo home</Link>}
        <Link href="/" className={cx("inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-line py-1.5 font-medium text-ink hover:bg-sunken focus-visible:rounded-full! sm:px-3 sm:text-small", active ? "px-3 text-small max-sm:min-h-10" : "px-4 text-[14px]")}>
          <IconArrowLeft className="hidden size-4 md:block" />
          <span className="md:hidden">Sign in</span>
          <span className="hidden md:inline">Back to sign-in</span>
        </Link>
      </div>
    </header>
    {tone === "night" && <div aria-hidden data-rise="bar" className="bg-night"><div className="h-7 rounded-t-sheet bg-paper" /></div>}
  </>;
}

/** On phones the name above the tabs doubles as the profile switch. Both placements use the same menu. */
export function DemoViewer({ role, person, state, mobile = false }: { role: "student" | "startup"; person: DemoPerson; state: DemoState; mobile?: boolean }) {
  if (role === "startup") {
    return (
      <div className="flex items-center gap-2 text-ink">
        {!mobile && <span className="hidden text-small text-ink-3 lg:inline">{isSampleCompany(state.company) ? "Sample startup" : "Your startup"}</span>}
        <StartupLogo name={state.company.name} size={mobile ? 40 : 20} />
        <div className="min-w-0">
          <p className={mobile ? "wrap-anywhere font-serif text-statement" : "max-w-[180px] truncate text-small font-medium"}>{state.company.name}</p>
          {mobile && <p className="wrap-anywhere text-label text-ink-2 min-[360px]:text-small">{state.company.industry}</p>}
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
