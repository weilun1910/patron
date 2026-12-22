/**
 * The frame of an inner page, "the mix" Felix chose on 9 Dec 2026. A page opens on the night ground with its title
 * in white, a paper sheet comes up over it, the things you can act on are raised cards, and counts are big serif
 * numerals. docs/design.md ("Building a page") says when to reach for each piece.
 *
 * Server-safe: no hooks in this file. <Seen> (seen.tsx) is the one client piece. Colours, sizes and shadows are the
 * tokens in src/app/globals.css. There is no class merging, so `className` here is for spacing and layout only:
 * never pass a background, a border, a shadow or a text size.
 */
import Link from "next/link";
import { IconArrowLeft } from "../icons";
import { cx } from "../ui";
import { Seen } from "./seen";

export { Seen } from "./seen";
export { barTone, type BarTone } from "./bar-tone";

const WIDE = "mx-auto w-full max-w-[1200px] px-6";

/* ---------- entrances ---------- */

type ArriveTag = "div" | "p" | "span" | "li" | "ul" | "ol" | "section" | "article" | "aside" | "header" | "h1" | "h2" | "h3" | "dl" | "figure" | "blockquote";

/** `--i` is an element's place in the order its block arrives in: the heading is 0, the line under it 1, and so on. */
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

/**
 * Comes in once when it is first drawn. `rise` fades up a short way, which suits a paragraph, a card or a row.
 * `lift` comes up from behind its own baseline, which is for a heading or a numeral (the kit's own headings already
 * do it). Inside a <Seen> or a <Section> below the fold it waits until the block scrolls into view.
 */
export function Arrive({ children, i = 0, kind = "rise", as: As = "div", className }: { children: React.ReactNode; i?: number; kind?: "rise" | "lift"; as?: ArriveTag; className?: string }) {
  return (
    <As data-arrive={kind} style={order(i)} className={className}>
      {children}
    </As>
  );
}

/** A hairline that draws from the left. With `fill` (0 to 1) it is a track with that much of it inked in. */
export function Rule({ i = 0, fill, strong, className }: { i?: number; fill?: number; strong?: boolean; className?: string }) {
  if (fill === undefined) return <span aria-hidden data-arrive="draw" style={order(i)} className={cx("block h-px w-full", strong ? "bg-ink" : "bg-line", className)} />;
  const part = Math.max(0, Math.min(1, fill));
  return (
    <span aria-hidden data-arrive="rise" style={order(i)} className={cx("block h-px w-full bg-hairline", className)}>
      <span data-arrive="draw" style={{ ...order(i), width: `${part * 100}%` }} className="block h-px bg-ink" />
    </span>
  );
}

/** A kept quote, with the copper wash drawn across it once. The words are there from the start. One on a screen. */
export function Mark({ children, i = 3 }: { children: React.ReactNode; i?: number }) {
  return (
    <span data-arrive="mark" style={order(i)}>
      {children}
    </span>
  );
}

/* ---------- the opening and the sheet ---------- */

/** The way one step back, above a title: "All startups" in a layout's header, "All roles" on a page's own header row. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group -mx-1.5 inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-sm px-1.5 text-small font-medium text-ink-3 transition-colors hover:text-ember">
      <IconArrowLeft className="size-3.5 transition-transform duration-200 ease-out-soft group-hover:-translate-x-0.5 motion-reduce:transform-none" />
      {children}
    </Link>
  );
}

/** Paper coming up over the night ground. Drawn once, by the last night block above the paper (globals.css). */
function SheetEdge({ by }: { by: "section" | "page" }) {
  return (
    <div aria-hidden data-rise={by} className="bg-night">
      <div className="h-7 rounded-t-sheet bg-paper" />
    </div>
  );
}

/** In the walkthrough the identity doubles as a profile switch on phones. Wider screens keep it by the home link. */
export function WorkspaceOpening({ back, mobile, mark, title, tag, lead, nav }: {
  back: React.ReactNode;
  mobile: React.ReactNode;
  mark?: React.ReactNode;
  title: React.ReactNode;
  tag: React.ReactNode;
  lead?: React.ReactNode;
  nav: React.ReactNode;
}) {
  return (
    <>
      <div data-opening="section" data-nav-at="foot" className="night bg-night">
        <header className="flex min-h-14 items-center justify-between gap-2 px-4 pt-2 sm:hidden">
          {mobile}
          {tag}
        </header>
        <Arrive as="header" className={cx(WIDE, "hidden items-center gap-3 py-3 sm:flex")}>
          {mark}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <p className="min-w-0 wrap-anywhere font-serif text-statement">{title}</p>
              {tag}
            </div>
            {lead && <p className="text-small text-ink-2">{lead}</p>}
          </div>
          {back}
        </Arrive>
        <Arrive i={1} className="mx-auto w-full max-w-[1200px] px-4 pb-0.5 sm:px-6">{nav}</Arrive>
      </div>
      <SheetEdge by="section" />
    </>
  );
}

/**
 * How a page opens: its title in the serif on the night ground, and then the paper sheet. Everything after it in
 * the page is on paper.
 *
 * - `part="page"` (the default) is a page's own opening. `part="section"` is for a layout whose pages share it (a
 *   student's name above their tabs): it gives way to a page under it that brings its own. Its title is not a
 *   heading, so the page under it keeps the one h1.
 * - `nav` sits under the top bar by default. With `navAt="foot"` it follows the title and meets the sheet.
 * - `notes` is for a layout's own notices (a view-only line, the owner's edit link). They sit above the title.
 * - `mark` is the logo or the photo at 64. Both keep their own colours on the dark ground. The disc that stands in
 *   for a hidden photo follows the ground, like a redaction bar.
 * - `tall` is for a page someone lands on. Leave it off for a page inside a section.
 * - `tone="paper"` puts the title on the sheet instead, for a page that is a form or a record with nothing to
 *   announce. The top bar is still night, and the sheet still comes up under it.
 * - `compact` is for a layout whose pages are tools (a startup's pages): the mark at 40 and the name at title size,
 *   so the header says whose pages these are and the work starts on the first screen. Give it `navAt="foot"`.
 */
export function Opening({
  part = "page",
  tone = "night",
  tall,
  compact,
  nav,
  navAt = "top",
  notes,
  eyebrow,
  mark,
  title,
  tag,
  lead,
  aside,
  children,
}: {
  part?: "page" | "section";
  tone?: "night" | "paper";
  tall?: boolean;
  compact?: boolean;
  nav?: React.ReactNode;
  navAt?: "top" | "foot";
  notes?: React.ReactNode;
  eyebrow?: React.ReactNode;
  mark?: React.ReactNode;
  title?: React.ReactNode;
  tag?: React.ReactNode;
  lead?: React.ReactNode;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const dashboard = part === "section" && navAt === "foot";
  const body = Boolean(mark || title || lead || aside || children);
  const headerPadding = tone === "paper" ? "pt-6 md:pt-8" : compact ? (eyebrow ? "pb-4 pt-4 md:pb-5 md:pt-5" : "pb-4 pt-6 md:pb-5 md:pt-7") : tall ? "pb-10 pt-12 md:pb-16 md:pt-20" : "pb-8 pt-9 md:pb-10 md:pt-12";
  const first = eyebrow ? 1 : 0;
  const Heading = part === "section" ? "p" : "h1";
  // With a mark, a phone shows it in the title's row and runs the rest the full width under it. From a tablet up
  // the mark is a column of its own on the left.
  const cell = mark ? "col-span-2 sm:col-span-1 sm:col-start-2" : undefined;
  const words = (
    <>
      {mark ? (
        <Arrive i={first} as="span" className={cx("flex shrink-0 self-center sm:col-start-1 sm:row-start-1", dashboard && "max-sm:row-span-2", compact ? undefined : "sm:row-span-4 sm:mt-1 sm:self-start")}>
          {mark}
        </Arrive>
      ) : null}
      {title ? (
        <div className={cx("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 self-center", Boolean(mark) && "sm:col-start-2", dashboard && "max-sm:justify-between max-sm:gap-1")}>
          <Heading data-arrive="lift" style={order(first)} className={cx("text-balance font-serif text-ink", compact ? "text-title" : "text-chapter md:text-display", dashboard && "max-sm:text-statement max-sm:wrap-anywhere")}>
            {title}
          </Heading>
          {tag ? (
            <Arrive i={first + 1} as="span" className={cx(compact ? "mt-0.5" : "mt-1.5", "inline-flex", dashboard && "max-sm:mt-0")}>
              {tag}
            </Arrive>
          ) : null}
        </div>
      ) : null}
      {lead ? (
        <Arrive i={first + 1} className={cx(compact ? "max-w-[76ch] text-body text-ink-2" : "max-w-[62ch] text-lead text-ink-2", Boolean(title) && (compact ? "mt-1.5" : "mt-3"), dashboard ? "col-start-2 max-sm:mt-0 max-sm:text-small max-sm:wrap-anywhere" : cell)}>
          {lead}
        </Arrive>
      ) : null}
      {children ? (
        <Arrive i={first + 2} className={cx(Boolean(title || lead) && (compact ? "mt-3.5" : "mt-6"), cell)}>
          {children}
        </Arrive>
      ) : null}
    </>
  );
  const block = (
    <div data-opening={part} data-nav-at={navAt} className={tone === "night" ? "night bg-night" : "bg-paper"}>
      {nav && navAt === "top" ? <div className={cx(WIDE, tone === "night" ? "pt-1.5" : "pt-0")}>{nav}</div> : null}
      {notes ? <div className={cx(WIDE, "flow-root pt-3", dashboard && "max-sm:empty:hidden")}>{notes}</div> : null}
      {eyebrow || body ? (
        <header className={cx(WIDE, dashboard && "max-sm:px-4 max-sm:pt-2 max-sm:pb-0", body ? headerPadding : "py-1.5")}>
          {eyebrow ? <Arrive className={cx("text-small text-ink-3", body && (compact ? "mb-2.5" : "mb-3"))}>{eyebrow}</Arrive> : null}
          {body ? (
            <div className={cx(Boolean(aside) && (compact ? "lg:flex lg:items-end lg:justify-between lg:gap-10" : "lg:flex lg:items-end lg:justify-between lg:gap-16"))}>
              <div className={cx("min-w-0", mark ? (compact ? "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5" : "grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 sm:gap-x-6") : undefined, dashboard && "max-sm:gap-x-2", Boolean(aside) && !compact && "lg:max-w-[760px]")}>{words}</div>
              {aside ? (
                <Arrive i={first + 2} className={cx(compact ? "mt-5" : "mt-8", "shrink-0 lg:mt-0")}>
                  {aside}
                </Arrive>
              ) : null}
            </div>
          ) : null}
        </header>
      ) : null}
      {nav && navAt === "foot" ? (
        <Arrive i={first + 2} className={cx(WIDE, "pb-0.5", dashboard && "max-sm:px-4")}>
          {nav}
        </Arrive>
      ) : null}
    </div>
  );
  // On night the sheet comes up after the opening. On paper it comes up first, right under the top bar.
  return tone === "night" ? (
    <>
      {block}
      <SheetEdge by={part} />
    </>
  ) : (
    <>
      <SheetEdge by={part} />
      {block}
    </>
  );
}

/* ---------- sections ---------- */

/**
 * One place on the page, the full width of the window, with its own ground. A page is a short stack of these, and
 * two neighbours never share a ground, so the page doesn't read as one long document.
 *
 * - `paper` is where you read.
 * - `floor` is a step below the paper, where a set of raised cards stands.
 * - `night` is the dark coming back, at most once below the opening, for the one moment the page is about.
 *
 * What is marked to arrive inside it waits until the section scrolls into view.
 */
export function Section({ tone = "paper", tight, narrow, id, children }: { tone?: "paper" | "floor" | "night"; tight?: boolean; narrow?: boolean; id?: string; children: React.ReactNode }) {
  const inner = cx("mx-auto w-full px-6", narrow ? "max-w-[760px]" : "max-w-[1200px]", tight ? "py-10 md:py-12" : "py-14 md:py-20");
  if (tone === "night") {
    return (
      <>
        <div aria-hidden className="bg-night">
          <div className="h-7 rounded-b-sheet bg-paper" />
        </div>
        <Seen as="section" id={id} mark="night" className="night bg-night">
          <div className={inner}>{children}</div>
        </Seen>
        <div aria-hidden className="bg-night">
          <div className="h-7 rounded-t-sheet bg-paper" />
        </div>
      </>
    );
  }
  return (
    <Seen as="section" id={id} mark={tone} className={tone === "floor" ? "bg-floor shadow-floor" : "bg-paper"}>
      <div className={inner}>{children}</div>
    </Seen>
  );
}

/**
 * A section's heading: large enough to own its section, in the serif, with one line under it that says what the
 * section is for. `aside` sits level with it on the right, for the section's one action. `as="h1"` is for the first
 * heading of a page whose opening belongs to its layout (a student's pages), where it is the page's title.
 */
export function SectionHeading({ children, lead, aside, as: As = "h2", className }: { children: React.ReactNode; lead?: React.ReactNode; aside?: React.ReactNode; as?: "h1" | "h2" | "h3"; className?: string }) {
  return (
    <div className={cx("flex flex-wrap items-end justify-between gap-x-10 gap-y-5", className)}>
      <div className="min-w-0 max-w-[720px]">
        <As data-arrive="lift" style={order(0)} className="text-balance font-serif text-title text-ink md:text-chapter">
          {children}
        </As>
        {lead ? (
          <Arrive i={1} as="p" className="mt-3 max-w-[58ch] text-lead text-ink-2">
            {lead}
          </Arrive>
        ) : null}
      </div>
      {aside ? (
        <Arrive i={1} className="shrink-0">
          {aside}
        </Arrive>
      ) : null}
    </div>
  );
}

/** The one sentence a page or a card is about, a step above a heading. */
export function Statement({ children, as: As = "p", className }: { children: React.ReactNode; as?: "p" | "h2" | "h3" | "blockquote"; className?: string }) {
  return <As className={cx("text-pretty text-statement text-ink", className)}>{children}</As>;
}

/** The line under a title or a heading, when it stands on its own. */
export function Lead({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cx("text-lead text-ink-2", className)}>{children}</p>;
}

/* ---------- surfaces ---------- */

/**
 * The classes of a raised card: white, with a soft shadow in place of a border. `lift` is for a card that is itself
 * a link or a button: it rises a little under the pointer and settles when pressed. `on` marks the chosen one of a set.
 */
export function raisedClass({ lift, on, extra }: { lift?: boolean; on?: boolean; extra?: string } = {}) {
  return cx(
    // The page's focus ring rounds what it is on to 6px (globals.css). A card keeps its own corner under it.
    "rounded-card bg-raised focus-visible:rounded-card!",
    on ? "shadow-raise ring-2 ring-ember" : "shadow-raise",
    lift && "transition-[box-shadow,translate] duration-200 ease-out-soft hover:-translate-y-0.5 hover:shadow-raise-hover active:translate-y-0 active:shadow-raise motion-reduce:translate-none motion-reduce:transition-none",
    extra,
  );
}

/** A raised card: something you can act on, or the one surface a page reads from. On paper or on the floor, never on night. */
export function Raised({ children, as: As = "div", lift, on, className }: { children: React.ReactNode; as?: "div" | "section" | "article" | "li"; lift?: boolean; on?: boolean; className?: string }) {
  return <As className={raisedClass({ lift, on, extra: className })}>{children}</As>;
}

/** A raised card that is a link. `fullLoad` makes it a plain link, for a route that must never be prefetched. */
export function RaisedLink({ href, fullLoad, children, className }: { href: string; fullLoad?: boolean; children: React.ReactNode; className?: string }) {
  const cls = raisedClass({ lift: true, extra: cx("group block", className) });
  return fullLoad ? (
    <a href={href} className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/**
 * A well: cut into the surface it is on, for things that are kept and read, not acted on (a quote from someone's
 * work, a record, a card's foot). Inside a raised card or on paper, never straight on the floor.
 */
export function Well({ children, as: As = "div", className }: { children: React.ReactNode; as?: "div" | "blockquote" | "figure" | "li" | "dl"; className?: string }) {
  return <As className={cx("rounded-control bg-sunken shadow-well", className)}>{children}</As>;
}

/**
 * The foot of a raised card: a strip a step below the card, across its bottom edge, for the few facts kept with it
 * (a stage, a date, a count) or the one question the card ends on. It is the last thing in the card, so the card
 * itself takes no bottom padding.
 */
export function CardFoot({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("rounded-b-card bg-floor shadow-floor", className)}>{children}</div>;
}

/** A panel on the night ground: a faint lift of the dark with a hairline of light around it. Only inside night. */
export function Smoked({ children, as: As = "div", className }: { children: React.ReactNode; as?: "div" | "section" | "li"; className?: string }) {
  return <As className={cx("rounded-card border border-hairline bg-surface", className)}>{children}</As>;
}

/* ---------- numerals ---------- */

/**
 * A count set as display type. `lg` is for the section a page's numbers are the point of. It comes up from behind
 * its own baseline once. `accent` is the one copper numeral a screen may have: the result the rest led to.
 */
export function Numeral({ children, size = "md", i = 0, accent, className }: { children: React.ReactNode; size?: "md" | "lg"; i?: number; accent?: boolean; className?: string }) {
  return (
    <span data-arrive="lift" style={order(i)} className={cx("block font-serif tabular-nums lining-nums", size === "lg" ? "text-numeral-lg" : "text-numeral", accent ? "text-copper" : "text-ink", className)}>
      {children}
    </span>
  );
}

/**
 * A numeral with what it counts under it, and a note under that when the count needs a reason. With `rule` the
 * numeral stands on a hairline that draws in: pass 1 for a full line, or the count's share of the largest in its
 * row, so a row of them reads as a narrowing.
 */
export function Count({ value, label, hint, note, size = "md", i = 0, accent, rule, className }: { value: React.ReactNode; label: React.ReactNode; hint?: React.ReactNode; note?: React.ReactNode; size?: "md" | "lg"; i?: number; accent?: boolean; rule?: number; className?: string }) {
  return (
    <div className={className}>
      <Numeral size={size} i={i} accent={accent}>
        {value}
      </Numeral>
      {rule === undefined ? null : <Rule i={i} fill={rule} className="mt-1.5" />}
      <Arrive i={i + 1} className={rule === undefined ? "mt-1" : "mt-3"}>
        <p className="text-body font-medium text-ink">{label}</p>
        {hint ? <p className="text-small text-ink-3">{hint}</p> : null}
        {note ? <p className="mt-2 max-w-[34ch] text-small text-ink-2">{note}</p> : null}
      </Arrive>
    </div>
  );
}
