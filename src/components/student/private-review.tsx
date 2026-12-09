"use client";

/**
 * The student's check of what Patron found in one private repo. Nothing from it is used until they press
 * Use these in my profile, and anything they leave out stays out (src/profile/service.ts, keepPrivateFindings).
 */
import { useEffect, useState } from "react";
import { tidyQuote } from "@/lib/quote";
import type { Evidence } from "@/core/types";
import { getPrivateFindingsAction, keepPrivateFindingsAction } from "@/app/actions";
import { Button, cx, plural } from "../ui";
import { Drawer, ErrorNote, Working, useAct } from "../ui-client";

type Findings = { label: string; items: Evidence[]; filesRead: string[] };

export function PrivateReview({ sourceId, label, onClose }: { sourceId: string | null; label: string; onClose: () => void }) {
  return (
    <Drawer open={!!sourceId} onClose={onClose} eyebrow="Private repo" title={`What Patron found in ${label}`} width={540}>
      {sourceId ? <ReviewBody key={sourceId} sourceId={sourceId} onClose={onClose} /> : null}
    </Drawer>
  );
}

function ReviewBody({ sourceId, onClose }: { sourceId: string; onClose: () => void }) {
  const [data, setData] = useState<Findings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [leaveOut, setLeaveOut] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState(false);
  const [act, busy, error] = useAct();

  useEffect(() => {
    let live = true;
    getPrivateFindingsAction(sourceId)
      .then((r) => {
        if (!live) return;
        setData({ label: r.source.label, items: r.items, filesRead: r.filesRead });
        setLeaveOut(new Set(r.items.filter((i) => i.review === "hidden").map((i) => i.id)));
      })
      .catch((e) => live && setLoadError(e instanceof Error ? e.message : "Patron couldn't load what it found. Try again in a minute."));
    return () => {
      live = false;
    };
  }, [sourceId]);

  if (loadError) return <ErrorNote>{loadError}</ErrorNote>;
  if (!data) return <Working>Loading what Patron found</Working>;
  if (!data.items.length) {
    return <p className="text-small text-ink-2">Patron couldn&apos;t find anything here it could use without giving away what the project is. You can remove it, or describe the work yourself instead.</p>;
  }
  if (saved) return <p className="rounded-control bg-moss-soft px-3 py-2 text-small text-moss-ink">Added. Patron is updating your profile, which takes about a minute.</p>;

  const allOut = data.items.every((i) => leaveOut.has(i.id));
  const flip = (id: string) =>
    setLeaveOut((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="text-small">
      <p className="text-ink-2">
        If you use these, founders see each line in bold with a label saying Patron read it in a private repo. The quote under it is only for you, so you can check Patron got it right. Leave out anything you&apos;d rather keep to yourself.
      </p>

      <ul className="mt-4 space-y-2.5">
        {data.items.map((it) => {
          const out = leaveOut.has(it.id);
          return (
            <li key={it.id} className={cx("rounded-card border p-3.5 transition-colors", out ? "border-dashed border-line bg-transparent" : "border-hairline bg-surface")}>
              <div className={cx("transition-opacity", out && "opacity-45")}>
                <p className={cx("font-semibold leading-snug text-ink", out && "line-through decoration-ink-4")}>{it.claim}</p>
                <p className="mt-2 text-label font-medium text-ink-3">Only you see this</p>
                <blockquote className="mt-1 border-l-2 border-line pl-3 leading-relaxed text-ink-3">{tidyQuote(it.quote)}</blockquote>
                {it.locator ? <p className="mt-1.5 font-mono text-[11px] text-ink-3">In {it.locator}</p> : null}
              </div>
              <div className="mt-2.5">
                <Button size="sm" variant={out ? "secondary" : "quiet"} onClick={() => flip(it.id)}>
                  {out ? "Put it back" : "Leave this out"}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {data.filesRead.length ? (
        <details className="mt-4 rounded-card border border-hairline px-3.5 py-2.5">
          <summary className="cursor-pointer text-label font-medium text-ink-2">Files Patron read ({data.filesRead.length})</summary>
          <ul className="mt-2 space-y-0.5">
            {data.filesRead.map((f) => (
              <li key={f} className="truncate font-mono text-[11px] text-ink-3">
                {f}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="mt-5 border-t border-hairline pt-3">
        {allOut ? <p className="mb-2.5 text-ink-2">You&apos;ve left everything out, so nothing from this repo goes into your profile.</p> : null}
        {!allOut && leaveOut.size ? <p className="mb-2.5 text-label text-ink-3">Using {plural(data.items.length - leaveOut.size, "line")}, leaving out {leaveOut.size}.</p> : null}
        <div className="flex items-center gap-1.5">
          <Button variant="primary" disabled={busy} onClick={() => act(() => keepPrivateFindingsAction(sourceId, [...leaveOut]), () => setSaved(true))}>
            {allOut ? "Save" : "Use these in my profile"}
          </Button>
          <Button variant="quiet" onClick={onClose}>
            Not yet
          </Button>
        </div>
        <ErrorNote>{error}</ErrorNote>
      </div>
    </div>
  );
}
