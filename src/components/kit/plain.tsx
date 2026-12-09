/**
 * A page that is one short statement and nothing else: "That page isn't here", "Something went wrong on this page",
 * "Opening it for you", "Patron can't reach its database".
 *
 * It has no opening of its own, so the sheet comes up right under the top bar. The statement stands on the sheet
 * about a third of the way down, in the page title's serif, with one line under it and its one or two buttons. The
 * paper around it is what makes it look meant, so it gets no box.
 *
 * `children` is the one extra thing such a page may carry, like the error text on a laptop. `actions` are its
 * buttons. Server-safe, and fine inside a client component.
 */
import { Arrive, Section } from "./index";

export function PlainPage({ title, lead, children, actions }: { title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <main>
      <Section>
        {/* --i0 is the wait a section adds so it comes in after the page's opening. This page has none, so it starts at once. */}
        <div style={{ "--i0": 0 } as React.CSSProperties} className="flex min-h-[44svh] flex-col justify-center pb-[8svh] pt-[6svh]">
          <h1 data-arrive="lift" style={{ "--i": 0 } as React.CSSProperties} className="max-w-[760px] text-balance font-serif text-chapter text-ink md:text-display">
            {title}
          </h1>
          {lead ? (
            <Arrive i={1} as="p" className="mt-4 max-w-[52ch] text-lead text-ink-2">
              {lead}
            </Arrive>
          ) : null}
          {children ? (
            <Arrive i={2} className="mt-5 max-w-[640px]">
              {children}
            </Arrive>
          ) : null}
          {actions ? (
            <Arrive i={3} className="mt-8 flex flex-wrap items-center gap-2.5">
              {actions}
            </Arrive>
          ) : null}
        </div>
      </Section>
    </main>
  );
}
