"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { DEMO_PEOPLE } from "./demo/graph";
import { motion } from "motion/react";
import { LogoMark } from "./logo-mark";
import { Avatar, StartupLogo } from "./faces";
import { photoOf } from "@/core/photos";
import { IconArrowLeft, IconChevronsUpDown } from "./icons";
import { Popover, settle } from "./ui-client";
import { cx } from "./ui";

const roles = [
  { id: "student", label: "Student", short: "Student", name: "Maya Ferreira" },
  { id: "startup", label: "Startup", short: "Startup", name: "Patron" },
  { id: "ocs", label: "Career office", short: "OCS", name: "Yale OCS" },
] as const;

/** The demo's role switcher stays inside the sample experience. */
export function DemoHeader() {
  const path = usePathname();
  const params = useSearchParams();
  const person = params.get("person") === "maya" ? "maya" : "omar";
  const name = DEMO_PEOPLE.find((p) => p.id === person)!.name;
  const active = roles.find((role) => path === `/demo/${role.id}`);
  const tone = path === "/demo" ? "page" : "night";
  return <>
    <header data-tone={tone} className={cx("sticky top-0 z-30 border-b backdrop-blur-md", tone === "page" ? "border-hairline bg-paper/85" : "night border-hairline bg-night")}>
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-2 px-6 py-2 sm:h-14 sm:flex-nowrap sm:gap-6 sm:py-0">
        <Link href="/demo" aria-label="Patron demo home" className="order-1 flex items-center gap-2 sm:order-none">
          <LogoMark className="size-6 shrink-0" />
          <span className="hidden text-[17px] font-semibold tracking-[-0.01em] text-ink sm:inline">patron</span>
        </Link>
        <nav aria-label="Demo roles" className="order-4 flex h-9 items-center rounded-full bg-sunken p-0.5 sm:order-none">
          {roles.map((role) => <Link key={role.id} href={`/demo/${role.id}?person=${person}`} aria-current={active?.id === role.id ? "page" : undefined}
            className={cx("relative grid h-8 place-items-center whitespace-nowrap rounded-full px-2 text-small font-medium transition-colors sm:px-3.5", active?.id === role.id ? "text-ink" : "text-ink-3 hover:text-ink-2")}>
            {active?.id === role.id && <motion.span layoutId="demo-active-role" className="absolute inset-0 rounded-full bg-raised shadow-lift" transition={settle} />}
            <span className="relative sm:hidden">{role.short}</span><span className="relative hidden sm:inline">{role.label}</span>
          </Link>)}
        </nav>
        <div className="order-2 min-w-0 flex-1 sm:order-none" />
        {active && active.id !== "ocs" && <div className="order-5 sm:order-none"><Popover width={260}
          trigger={(open) => <button type="button" aria-label="Viewing as" className={cx("flex h-9 items-center gap-2 rounded-full border bg-raised px-3 text-small", open ? "border-ink-3" : "border-line hover:border-ink-3")}>
            <span className="hidden text-ink-3 md:inline">Viewing as</span>
            {active.id === "student" ? <Avatar name={name} photo={person === "omar" ? photoOf("stu_omar-haddad") : null} size={20} /> : <StartupLogo name={active.name} size={20} />}
            <span className="max-w-[120px] truncate font-medium text-ink">{active.id === "student" ? name : active.name}</span>
            <IconChevronsUpDown className="size-3.5 text-ink-3" />
          </button>}>
          {(close) => <div className="px-2 py-2">
            <p className="px-2 pb-1 text-label font-medium text-ink-3">{active.id === "student" ? "Students" : "Startups"}</p>
            {active.id === "student" ? DEMO_PEOPLE.map((p) => <Link key={p.id} href={`/demo/student?person=${p.id}`} onClick={close}
              className={cx("block rounded-control px-3 py-2 text-small font-medium text-ink hover:bg-sunken", p.id === person && "bg-sunken")}>{p.name}</Link>)
              : <button type="button" onClick={close} className="w-full rounded-control bg-sunken px-3 py-2 text-left text-small font-medium text-ink">{active.name}</button>}
          </div>}
        </Popover></div>}
        <Link href="/" className="order-3 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-3 py-1.5 text-small font-medium text-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:order-none">
          <IconArrowLeft className="size-4" /> Back to sign-in
        </Link>
      </div>
    </header>
    {tone === "night" && <div aria-hidden data-rise="bar" className="bg-night"><div className="h-7 rounded-t-sheet bg-paper" /></div>}
  </>;
}
