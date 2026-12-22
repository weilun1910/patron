/**
 * The frame of a page that is a tool someone works in or checks: the career office dashboard, a startup's pages, the
 * admin pages.
 *
 * <Opening> and <Section> are for a page that is read from the top down, so they give every part a screen of room. A
 * tool wants everything close together instead. It opens on a short strip of the night ground (the title, one line
 * and a note, or the title with its tabs under it), and then a board on the sheet holds a tight grid of panels. Under
 * a layout that already has a night header (a startup's logo, name and tabs), a page skips the strip and starts its
 * board with a <Head>.
 *
 * Server-safe. Like the rest of the kit there is no class merging, so `className` is for a piece's place in a grid:
 * never a background, a border, a shadow or a text size.
 */
import { cx } from "../ui";
import { Arrive, BackLink, Raised, Seen } from "./index";

const WIDE = "mx-auto w-full max-w-[1200px] px-4 sm:px-6";

/** `--i` is an element's place in the order its block arrives in. */
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

/**
 * How a tool page opens: its title in the serif on the night ground with one line under it, about 130px tall, and
 * then the paper sheet. `aside` sits at the right, level with the line, for a short note or a count. `eyebrow` says
 * where the page sits, or holds the link back.
 *
 * `nav` is a set of tabs. They sit under the title, at the foot of the strip, and meet the sheet. A layout whose
 * pages share one strip (the admin tabs) passes `part="section"`: its title is then not a heading, so each page under
 * it keeps the one h1.
 *
 * With `compact` a phone keeps the tag next to the title and puts the line under both.
 *
 * It stands in for <Opening>, so it draws the sheet's edge the same way (globals.css hides the top bar's and a
 * layout's when a page has its own).
 */
export function Strip({ part = "page", compact, eyebrow, title, line, aside, nav }: { part?: "page" | "section"; compact?: boolean; eyebrow?: React.ReactNode; title: React.ReactNode; line?: React.ReactNode; aside?: React.ReactNode; nav?: React.ReactNode }) {
  const first = eyebrow ? 1 : 0;
  const Title = part === "section" ? "p" : "h1";
  return (
    <>
      <div data-opening={part} data-nav-at={nav ? "foot" : undefined} className="night bg-night">
        <header className={cx(WIDE, "pt-6 md:pt-8", nav ? "pb-2" : "pb-6 md:pb-7", compact && (nav ? "max-sm:pt-2 max-sm:pb-0" : "max-sm:py-2"))}>
          <div className={cx("lg:flex lg:items-end lg:justify-between lg:gap-14", compact && "max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-2")}>
            <div className={cx("min-w-0", compact && "max-sm:contents")}>
              {eyebrow ? (
                <Arrive i={0} className="mb-1.5 text-small text-ink-3">
                  {eyebrow}
                </Arrive>
              ) : null}
              <Title data-arrive="lift" style={order(first)} className={cx("text-balance font-serif text-title text-ink md:text-chapter", compact && "max-sm:text-statement")}>
                {title}
              </Title>
              {line ? (
                <Arrive i={first + 1} as="p" className={cx("mt-1.5 max-w-[92ch] text-body text-ink-2", compact && "max-sm:col-span-2 max-sm:mt-0 max-sm:text-small")}>
                  {line}
                </Arrive>
              ) : null}
            </div>
            {aside ? (
              <Arrive i={first + 2} className={cx("mt-4 shrink-0 lg:mt-0", compact && "max-sm:col-start-2 max-sm:row-start-1 max-sm:mt-0")}>
                {aside}
              </Arrive>
            ) : null}
          </div>
        </header>
        {/* The tabs pull out by their own padding, so the first tab's word starts where the title does. */}
        {nav ? (
          <Arrive i={first + 1} className={cx(WIDE, "pb-0.5")}>
            <div className={compact ? "-mx-1 sm:-mx-3" : "-mx-3"}>{nav}</div>
          </Arrive>
        ) : null}
      </div>
      <div aria-hidden data-rise={part} className="bg-night">
        <div className="h-7 rounded-t-sheet bg-paper" />
      </div>
    </>
  );
}

/** The sheet under a strip. It starts close under the sheet's edge, so the first row of panels is on the first screen. */
export function Board({ children }: { children: React.ReactNode }) {
  return (
    <Seen as="section" mark="paper" className="bg-paper">
      <div className={cx(WIDE, "pb-16 pt-1 md:pb-20 md:pt-2")}>{children}</div>
    </Seen>
  );
}

/**
 * A page's own header row, the first thing on its board: the page's title at title size with its chips under it, and
 * the page's actions at the right. It is for a page under a layout whose night header already says whose pages these
 * are, so it carries the page's one h1. `back` is the kit's <BackLink> above the title, for a page one step inside
 * a tab. `line` is one sentence under the title. Chips go in as children.
 */
export function Head({ back, title, tag, line, aside, children }: { back?: { href: string; label: string }; title: React.ReactNode; tag?: React.ReactNode; line?: React.ReactNode; aside?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Arrive as="header" i={0} className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pb-4">
      <div className="min-w-0">
        {back ? (
          <div className="-mt-1 mb-0.5 flex">
            <BackLink href={back.href}>{back.label}</BackLink>
          </div>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-balance font-serif text-title text-ink">{title}</h1>
          {tag ? <span className="mt-0.5 inline-flex">{tag}</span> : null}
        </div>
        {line ? <p className="mt-1 max-w-[84ch] text-body text-ink-2">{line}</p> : null}
        {children ? <div className="mt-2.5">{children}</div> : null}
      </div>
      {aside ? <div className="max-w-full shrink-0">{aside}</div> : null}
    </Arrive>
  );
}

/**
 * The line a board can open on: what this page is, in a sentence or two, with a count or an action at the right.
 * It holds the page's h1. When tabs above already name the page, leave `show` off and the title is there for a
 * screen reader only, so the word isn't said twice. `show` is for a page no tab names.
 */
export function About({ title, show, children, aside }: { title: string; show?: boolean; children?: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <Arrive i={0} className="mb-4 flex flex-wrap items-end justify-between gap-x-10 gap-y-2 md:mb-5">
      {/* The words give way first, so a count or a pair of filters keeps its place on the same line while there is room. */}
      <div className="min-w-0 flex-1 basis-[26rem]">
        <h1 className={show ? "font-serif text-statement text-ink" : "sr-only"}>{title}</h1>
        {children ? <p className={cx("max-w-[96ch] text-pretty text-small text-ink-2", show && "mt-1")}>{children}</p> : null}
      </div>
      {aside ? <div className="w-full shrink-0 sm:w-auto">{aside}</div> : null}
    </Arrive>
  );
}

/**
 * The head of a board about one person or one company: the mark, the name as the page's h1 in the serif, its tags
 * and a line of facts, what you can do to it at the right, and its counts along the foot. `children` is a line or
 * two more under the facts.
 */
export function Subject({ mark, name, tags, facts, children, actions, stats, i = 0 }: { mark?: React.ReactNode; name: React.ReactNode; tags?: React.ReactNode; facts?: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode; stats?: Array<{ value: number; label: string }>; i?: number }) {
  return (
    <Arrive i={i}>
      <Raised as="section" className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 px-5 py-5 sm:px-6">
          <div className={cx("min-w-0", mark ? "grid grid-cols-[auto_minmax(0,1fr)] gap-x-4" : undefined)}>
            {mark ? <span className="mt-0.5 flex self-start">{mark}</span> : null}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <h1 className="min-w-0 break-words font-serif text-title text-ink">{name}</h1>
                {tags}
              </div>
              {facts ? <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-small text-ink-2">{facts}</p> : null}
              {children}
            </div>
          </div>
          {actions ? <div className="flex flex-wrap items-start gap-2">{actions}</div> : null}
        </div>
        {stats?.length ? <Stats wrap stats={stats} className="border-t border-hairline px-5 py-4 sm:px-6" /> : null}
      </Raised>
    </Arrive>
  );
}

/**
 * The heading of a panel: its title in the serif, one line under it saying what the panel shows, and a count or the
 * panel's one action at the right. <Panel> uses it. A part of a board that is not a card (a list of raised cards, the
 * shortlist) uses it bare, so every part of a board is headed the same way. The words give way first, so the action
 * keeps its place beside the title while there is room for both.
 */
export function PanelHead({ title, hint, aside, wide, as: As = "h2" }: { title: React.ReactNode; hint?: React.ReactNode; aside?: React.ReactNode; /** The hint runs the width of the board, for a part that is not a card. */ wide?: boolean; as?: "h1" | "h2" | "h3" }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-2">
      <div className={cx("min-w-0", aside ? "flex-1 basis-[16rem]" : undefined)}>
        <As className="font-serif text-statement text-ink">{title}</As>
        {hint ? <p className={cx("mt-0.5 text-pretty text-small text-ink-3", wide ? "max-w-[124ch]" : "max-w-[88ch]")}>{hint}</p> : null}
      </div>
      {aside ? <div className="max-w-full shrink-0">{aside}</div> : null}
    </div>
  );
}

/**
 * One panel of a board: a raised card with its heading in the serif and one line under it saying what the panel
 * shows. Panels in one row of a grid come out the same height, and what is inside can push itself to the bottom with
 * `mt-auto`. `flush` is for a table or a list that runs to the panel's edges. `aside` sits at the right of the
 * heading, for a count or the panel's one action. `i` is its place in the order the panels come in.
 */
export function Panel({ title, hint, aside, children, flush, i = 0, as = "h2", className }: { title: React.ReactNode; hint?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; flush?: boolean; i?: number; as?: "h1" | "h2" | "h3"; className?: string }) {
  return (
    <Arrive i={Math.min(i, 6)} className={cx("flex min-w-0", className)}>
      <Raised as="section" className={cx("flex w-full min-w-0 flex-col", flush && "overflow-hidden")}>
        <header className="px-5 pt-5 sm:px-6">
          <PanelHead title={title} hint={hint} aside={aside} as={as} />
        </header>
        <div className={cx("flex min-w-0 flex-1 flex-col", flush ? "pt-4" : "px-5 pb-5 pt-4 sm:px-6 sm:pb-6")}>{children}</div>
      </Raised>
    </Arrive>
  );
}

/**
 * Counts side by side in even columns, each with its label under it. The numerals are in the sans and only as large
 * as a tile needs. They step down a size when a count runs to five figures on a phone, where three share about
 * 300px, and to six figures anywhere. `wrap` is for four or more: two to a line on a phone. `accent` puts one number
 * in copper, for the one count a row of tiles is about.
 */
export function Stats({ stats, wrap, className }: { stats: Array<{ value: number; label: string; accent?: boolean }>; wrap?: boolean; className?: string }) {
  const figures = Math.max(...stats.map((s) => String(s.value).length));
  const size = figures >= 6 ? "text-statement" : figures >= 5 ? "text-statement sm:text-title" : "text-title";
  return (
    <dl className={cx("grid gap-x-5", wrap ? "grid-cols-2 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12" : undefined, className)} style={wrap ? undefined : { gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
      {stats.map((s) => (
        <div key={s.label} className="flex min-w-0 flex-col-reverse justify-end">
          <dt className="text-small text-ink-2">{s.label}</dt>
          <dd className={cx("font-semibold tabular-nums tracking-[-0.02em]", s.accent ? "text-copper" : "text-ink", size)}>{s.value.toLocaleString("en-US")}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A stat tile: what the numbers are about, and then two or three of them as <Stats>. */
export function Tile({ title, icon, stats, i = 0, className }: { title: string; icon?: React.ReactNode; stats: Array<{ value: number; label: string; accent?: boolean }>; i?: number; className?: string }) {
  return (
    <Arrive i={Math.min(i, 6)} className={cx("flex min-w-0", className)}>
      <Raised as="section" className="w-full min-w-0 px-5 pb-[18px] pt-4 sm:px-6">
        <h2 className="flex items-center gap-2 text-small font-semibold text-ink">
          {icon ? <span className="flex shrink-0 text-ink-3">{icon}</span> : null}
          {title}
        </h2>
        <Stats stats={stats} className="mt-2" />
      </Raised>
    </Arrive>
  );
}
