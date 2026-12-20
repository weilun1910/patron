"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { motion } from "motion/react";
import { IconCheck, IconChevronsUpDown, IconPlus } from "./icons";
import type { DirectoryEntry } from "@/lib/directory";
import { Popover, settle } from "./ui-client";
import { LogoMark } from "./logo-mark";
import { Avatar, StartupLogo, type FaceSize } from "./faces";
import { barTone, type BarTone } from "./kit/bar-tone";
import { SampleTag, cx } from "./ui";

type Persona = "student" | "startup" | "ocs";
// `short` is what a phone shows, where the full row does not fit.
const PERSONAS: Array<{ key: Persona; label: string; short?: string }> = [
  { key: "student", label: "Student" },
  { key: "startup", label: "Startup" },
  { key: "ocs", label: "Career office", short: "OCS" },
];
const LAST = (p: Persona) => `patron.last.${p}`;

/** Sent when a student's name or photo changes on the page, so the student picker asks for the list again. */
const STUDENTS_CHANGED = "patron:students-changed";
export function studentsChanged(): void {
  window.dispatchEvent(new Event(STUDENTS_CHANGED));
}

/** Forgets a student who deleted their profile, so the Student tab stops leading to them. */
export function forgetLastStudent(studentId: string): void {
  if (window.localStorage.getItem(LAST("student")) === studentId) window.localStorage.removeItem(LAST("student"));
}

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="Patron home">
      <LogoMark className="size-6 shrink-0" />
      <span className="hidden text-[17px] font-semibold tracking-[-0.01em] text-ink sm:inline">patron</span>
    </Link>
  );
}

/** The list of students, or null when it could not be fetched (which says nothing about who exists). */
async function fetchStudents(): Promise<DirectoryEntry[] | null> {
  try {
    const res = await fetch("/api/directory", { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { students?: DirectoryEntry[] };
    return Array.isArray(body.students) ? body.students : null;
  } catch {
    return null;
  }
}

/** A startup's logo or a student's photo in the picker. Both keep their own colours on the night bar. */
function Mark({ entry, persona, size }: { entry: DirectoryEntry; persona: "student" | "startup"; size: FaceSize }) {
  return <span className="flex shrink-0">{persona === "startup" ? <StartupLogo name={entry.name} logo={entry.logo} size={size} /> : <Avatar name={entry.name} photo={entry.photo} size={size} />}</span>;
}

/**
 * The top bar, and under it the top of the paper sheet.
 *
 * `tone` is what the bar stands on (src/components/kit/bar-tone.ts). Left out, it follows the route: night on every
 * inner page, paper on the home page. On night the paper comes up under the bar with a round corner. That edge is
 * for a page with no opening of its own: when a page has one, the opening draws it and globals.css hides this one.
 */
export function TopBar({ startups, tone: given }: { startups: DirectoryEntry[]; tone?: BarTone }) {
  const pathname = usePathname();
  const tone = given ?? barTone(pathname);
  return (
    <>
      <Bar startups={startups} tone={tone} />
      {tone === "night" ? (
        <div aria-hidden data-rise="bar" className="bg-night">
          <div className="h-7 rounded-t-sheet bg-paper" />
        </div>
      ) : null}
    </>
  );
}

/**
 * There is no login in the MVP. The switcher stands in for one: pick a side, then pick who you are.
 *
 * Startup names come with the page. Student names do not: they are fetched here, and only on the student
 * side, so nothing about a student rides along on a founder or OCS page.
 */
function Bar({ startups, tone }: { startups: DirectoryEntry[]; tone: BarTone }) {
  const pathname = usePathname();
  const router = useRouter();
  const group = useId();
  const persona: Persona | null = pathname.startsWith("/student") ? "student" : pathname.startsWith("/startup") ? "startup" : pathname.startsWith("/ocs") ? "ocs" : null;
  const currentId = persona === "student" || persona === "startup" ? pathname.split("/")[2] : undefined;

  const [students, setStudents] = useState<DirectoryEntry[] | null>(null);
  // True once the list has really arrived. A failed fetch leaves an empty list and this false, so a
  // remembered student is only forgotten when the list says they are gone.
  const [listed, setListed] = useState(false);
  // Asked for again when a name or photo changes on the page (studentsChanged).
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    const again = () => setAsked((n) => n + 1);
    window.addEventListener(STUDENTS_CHANGED, again);
    return () => window.removeEventListener(STUDENTS_CHANGED, again);
  }, []);
  // Asked for again on each student page, so a profile made a moment ago is in the list.
  useEffect(() => {
    if (persona !== "student") return;
    let cancelled = false;
    fetchStudents().then((next) => {
      if (cancelled) return;
      setStudents(next ?? []);
      setListed(next !== null);
    });
    return () => {
      cancelled = true;
    };
  }, [persona, pathname, asked]);

  const loading = persona === "student" && students === null;
  const list = persona === "student" ? (students ?? []) : persona === "startup" ? startups : [];
  // In the visitor's own copy of a sample startup, the sample's row is the current one.
  const current = list.find((e) => e.id === currentId || (!!currentId && e.copyId === currentId));

  useEffect(() => {
    if (current && persona) window.localStorage.setItem(LAST(persona), current.id);
  }, [current, persona]);

  // A student page that no longer exists is forgotten, so the Student tab stops leading to it.
  useEffect(() => {
    if (persona !== "student" || !listed || !currentId || current) return;
    if (window.localStorage.getItem(LAST("student")) === currentId) window.localStorage.removeItem(LAST("student"));
  }, [persona, listed, currentId, current]);

  const go = (p: Persona) => {
    if (p === "ocs") return router.push("/ocs");
    const last = window.localStorage.getItem(LAST(p));
    // Going back to the student side never asks for the list of students from a startup or OCS page:
    // it goes straight to the remembered profile, and the student side loads its own list there.
    const known = !last ? false : p === "student" ? true : startups.some((e) => e.id === last);
    const entry = p === "startup" ? startups.find((e) => e.id === last) : undefined;
    // The route that makes a copy of a sample is opened with a full page load, never by the router.
    if (entry?.fullLoad && entry.href) return window.location.assign(entry.href);
    router.push(known ? (entry?.href ?? `/${p}/${last}`) : `/${p}`);
  };

  return (
    <header
      data-tone={tone}
      className={cx(
        "sticky top-0 z-30 border-b backdrop-blur-md",
        tone === "page" && "border-hairline bg-paper/85",
        // The block above the bar only shows when the page is pulled down past its top.
        tone === "night" && "night border-hairline bg-night before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-[60vh] before:bg-night",
        // Over the home page's film. The home page styles this one.
        tone === "film" && "night border-transparent bg-night/20",
      )}
    >
      <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-2 px-6 sm:gap-6">
        <Logo />
        <div className="flex h-9 items-center rounded-full bg-sunken p-0.5">
          {PERSONAS.map((p) => {
            const active = persona === p.key;
            return (
              <button key={p.key} type="button" aria-label={p.label} aria-current={active ? "page" : undefined} onClick={() => go(p.key)} className={cx("relative h-8 whitespace-nowrap rounded-full px-2 text-small font-medium transition-colors sm:px-3.5", active ? "text-ink" : "text-ink-3 hover:text-ink-2")}>
                {active ? <motion.span layoutId={`persona-${group}`} className="absolute inset-0 rounded-full bg-raised shadow-lift" transition={settle} /> : null}
                <span className="relative">
                  {p.short ? (
                    <>
                      <span className="sm:hidden">{p.short}</span>
                      <span className="hidden sm:inline">{p.label}</span>
                    </>
                  ) : (
                    p.label
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="min-w-0 flex-1" />
        {persona === "student" || persona === "startup" ? (
          <Popover
            width={320}
            trigger={(open) => (
              <button type="button" aria-label="Viewing as" className={cx("flex h-9 min-w-0 shrink items-center gap-1.5 rounded-full border bg-raised pl-3 pr-2 text-small transition-colors sm:gap-2", open ? "border-ink-3" : "border-line hover:border-ink-3")}>
                <span className="hidden text-ink-3 md:inline">Viewing as</span>
                {loading ? (
                  <span className="h-2.5 w-12 rounded-full bg-sunken sm:w-24" aria-hidden />
                ) : (
                  <>
                    {current ? <Mark entry={current} persona={persona} size={20} /> : null}
                    <span className="max-w-[56px] truncate font-medium text-ink sm:max-w-[180px]">{current?.name ?? (persona === "student" ? "Choose a student" : "Choose a startup")}</span>
                  </>
                )}
                <IconChevronsUpDown className="size-3.5 text-ink-3" />
              </button>
            )}
          >
            {(close) => (
              <div>
                <p className="px-2.5 pb-1 pt-1.5 text-label font-medium text-ink-3">{persona === "student" ? "Students" : "Startups"}</p>
                {list.map((e) => {
                  const row = (
                    <>
                      <Mark entry={e} persona={persona} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-small font-medium text-ink">{e.name}</span>
                          {e.isSample ? <SampleTag /> : null}
                        </span>
                        <span className="block truncate text-label text-ink-3">{e.detail}</span>
                      </span>
                      {e === current ? <IconCheck className="size-4 text-ink" /> : null}
                    </>
                  );
                  const rowClass = "flex items-center gap-3 rounded-control px-2.5 py-2 hover:bg-sunken";
                  // A plain link for the route that makes a copy of a sample, so it is never prefetched.
                  return e.fullLoad && e.href ? (
                    <a key={e.id} href={e.href} onClick={close} className={rowClass}>
                      {row}
                    </a>
                  ) : (
                    <Link key={e.id} href={e.href ?? `/${persona}/${e.id}`} onClick={close} className={rowClass}>
                      {row}
                    </Link>
                  );
                })}
                <div className="my-1.5 h-px bg-hairline" />
                <Link href={persona === "student" ? "/student/new" : "/startup/new"} onClick={close} className="flex items-center gap-2 rounded-control px-2.5 py-2 text-small font-medium text-ink hover:bg-sunken">
                  <IconPlus className="size-4" />
                  {persona === "student" ? "Start a new student profile" : "Add a startup"}
                </Link>
              </div>
            )}
          </Popover>
        ) : null}
      </div>
    </header>
  );
}
