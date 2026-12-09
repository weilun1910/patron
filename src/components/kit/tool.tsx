/**
 * The frame of a page that is a tool someone checks: the career office dashboard, the admin pages.
 *
 * <Opening> and <Section> are for a page that is read from the top down, so they give every part a screen of room. A
 * tool wants everything close together instead. It opens on a short strip of the night ground (the title, one line
 * and a note), and then a board on the sheet holds a tight grid of panels.
 *
 * Server-safe. Like the rest of the kit there is no class merging, so `className` is for a piece's place in a grid:
 * never a background, a border, a shadow or a text size.
 */
import { cx } from "../ui";
import { Arrive, Raised, Seen } from "./index";

const WIDE = "mx-auto w-full max-w-[1200px] px-6";

/** `--i` is an element's place in the order its block arrives in. */
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

/**
 * How a tool page opens: its title in the serif on the night ground with one line under it, about 130px tall, and
 * then the paper sheet. `aside` sits at the right, level with the line, for a short note or a count. `eyebrow` says
 * where the page sits, or holds the link back.
 *
 * It stands in for <Opening>, so it draws the sheet's edge the same way (globals.css hides the top bar's and a
 * layout's when a page has its own).
 */
export function Strip({ eyebrow, title, line, aside }: { eyebrow?: React.ReactNode; title: React.ReactNode; line?: React.ReactNode; aside?: React.ReactNode }) {
  const first = eyebrow ? 1 : 0;
  return (
    <>
      <div data-opening="page" className="night bg-night">
        <header className={cx(WIDE, "pb-6 pt-6 md:pb-7 md:pt-8")}>
          <div className="lg:flex lg:items-end lg:justify-between lg:gap-14">
            <div className="min-w-0">
              {eyebrow ? (
                <Arrive i={0} className="mb-1.5 text-small text-ink-3">
                  {eyebrow}
                </Arrive>
              ) : null}
              <h1 data-arrive="lift" style={order(first)} className="text-balance font-serif text-title text-ink md:text-chapter">
                {title}
              </h1>
              {line ? (
                <Arrive i={first + 1} as="p" className="mt-1.5 max-w-[92ch] text-body text-ink-2">
                  {line}
                </Arrive>
              ) : null}
            </div>
            {aside ? (
              <Arrive i={first + 2} className="mt-4 shrink-0 lg:mt-0">
                {aside}
              </Arrive>
            ) : null}
          </div>
        </header>
      </div>
      <div aria-hidden data-rise="page" className="bg-night">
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
 * One panel of a board: a raised card with its heading in the serif and one line under it saying what the panel
 * shows. Panels in one row of a grid come out the same height, and what is inside can push itself to the bottom with
 * `mt-auto`. `flush` is for a table or a list that runs to the panel's edges. `i` is its place in the order the
 * panels come in.
 */
export function Panel({ title, hint, children, flush, i = 0, className }: { title: string; hint?: React.ReactNode; children: React.ReactNode; flush?: boolean; i?: number; className?: string }) {
  return (
    <Arrive i={Math.min(i, 6)} className={cx("flex min-w-0", className)}>
      <Raised as="section" className={cx("flex w-full min-w-0 flex-col", flush && "overflow-hidden")}>
        <header className="px-5 pt-5 sm:px-6">
          <h2 className="font-serif text-statement text-ink">{title}</h2>
          {hint ? <p className="mt-0.5 max-w-[64ch] text-small text-ink-3">{hint}</p> : null}
        </header>
        <div className={cx("flex min-w-0 flex-1 flex-col", flush ? "pt-4" : "px-5 pb-5 pt-4 sm:px-6 sm:pb-6")}>{children}</div>
      </Raised>
    </Arrive>
  );
}

/**
 * A stat tile: what the numbers are about, and then two or three of them side by side in even columns. The numerals
 * are in the sans and only as large as a tile needs. They step down a size when a count runs to five figures on a
 * phone, where three share about 300px, and to six figures anywhere.
 */
export function Tile({ title, icon, stats, i = 0, className }: { title: string; icon?: React.ReactNode; stats: Array<{ value: number; label: string }>; i?: number; className?: string }) {
  const figures = Math.max(...stats.map((s) => String(s.value).length));
  const size = figures >= 6 ? "text-statement" : figures >= 5 ? "text-statement sm:text-title" : "text-title";
  return (
    <Arrive i={Math.min(i, 6)} className={cx("flex min-w-0", className)}>
      <Raised as="section" className="w-full min-w-0 px-5 pb-[18px] pt-4 sm:px-6">
        <h2 className="flex items-center gap-2 text-small font-semibold text-ink">
          {icon ? <span className="flex shrink-0 text-ink-3">{icon}</span> : null}
          {title}
        </h2>
        <dl className="mt-2 grid gap-x-5" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
          {stats.map((s) => (
            <div key={s.label} className="flex min-w-0 flex-col-reverse justify-end">
              <dt className="text-small text-ink-2">{s.label}</dt>
              <dd className={cx("font-semibold tabular-nums tracking-[-0.02em] text-ink", size)}>{s.value.toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      </Raised>
    </Arrive>
  );
}
