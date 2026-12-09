/**
 * The few pieces the student's pages share on top of the kit (./index.tsx). Server-safe: no hooks in this file.
 *
 * The kit says what is raised and what is cut in. These say the two things a student's pages add: what is switched
 * off or not there yet (a slot), and a line that reports how something went (a strip). Like the kit, `className` on
 * them is for spacing and layout only.
 */
import { cx } from "../ui";

/**
 * A slot: a dashed outline lying flat on the ground it is on. It is the opposite of a raised card, so it stands for
 * something that is switched off (a source Patron may not read, work left out of matching) or not there yet (nothing
 * read, a place to add something). `press` is for a slot that is itself a button or a link.
 */
export function slotClass({ press, extra }: { press?: boolean; extra?: string } = {}) {
  return cx("rounded-card border border-dashed border-line", press && "text-ink-2 transition-colors duration-150 hover:border-ink-3 hover:text-ink", extra);
}

export function Slot({ children, as: As = "div", className }: { children: React.ReactNode; as?: "div" | "p" | "li"; className?: string }) {
  return <As className={slotClass({ extra: className })}>{children}</As>;
}

/**
 * A strip: one line that reports how something stands. `plain` is cut in like a well, for something still going or a
 * plain fact. `moss` is a yes or a finished job, `rust` is something that went wrong, and `ember` is something waiting
 * on the person reading it. On paper, on the floor or inside a raised card.
 */
export function Strip({ tone = "plain", children, as: As = "div", className }: { tone?: "plain" | "moss" | "rust" | "ember"; children: React.ReactNode; as?: "div" | "p"; className?: string }) {
  return (
    <As
      className={cx(
        "rounded-control",
        tone === "plain" && "bg-sunken text-ink-2 shadow-well",
        tone === "moss" && "bg-moss-soft text-moss-ink",
        tone === "rust" && "bg-rust-soft text-rust",
        tone === "ember" && "bg-ember-soft text-ember-ink",
        className,
      )}
    >
      {children}
    </As>
  );
}

/**
 * The small square an icon sits in at the head of a row. Cut in, so the row's own surface stays the raised thing.
 * `ember` is for the row Patron is working on right now, `rust` for one that went wrong, and `off` leaves the square
 * out for a row that is switched off, since a slot has nothing to cut into.
 */
export function IconTile({ children, tone = "plain", className }: { children: React.ReactNode; tone?: "plain" | "ember" | "rust" | "off"; className?: string }) {
  return (
    <span
      className={cx(
        "grid size-8 shrink-0 place-items-center rounded-control transition-colors duration-200",
        tone === "plain" && "bg-sunken text-ink-2 shadow-well",
        tone === "ember" && "bg-ember-soft text-ember-ink",
        tone === "rust" && "bg-rust-soft text-rust",
        tone === "off" && "text-ink-4",
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * A sample of another screen, kept lit on the night ground: white, with the daytime colours back inside it. For the
 * one thing a night section is about, like the card a founder gets. `className` is for spacing and layout only.
 */
export function Lit({ children, as: As = "div", className }: { children: React.ReactNode; as?: "div" | "article"; className?: string }) {
  return <As className={cx("day rounded-card bg-raised text-ink", className)}>{children}</As>;
}
