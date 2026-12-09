"use client";

/**
 * The bits of a shared copy of Patron (PATRON_REQUIRE_OWNER=1) that tell people what they can do on a page.
 *
 * - ViewOnlyNote: one plain line above a page someone can look at but not change.
 * - OwnerLink: the owner's edit link. It opens the profile or startup in any browser, so it is how the owner gets back
 *   in after clearing cookies. It shows as a card the first time, and as a small "Copy your edit link" after that.
 *   Both sit under a section's tabs on the night ground. The card is a notice, so it stays lit there (`day`).
 *   The link is fetched from the owner's own cookie only when they ask for it, so it is never in the page itself.
 */
import { useEffect, useState } from "react";
import { getOwnerLinkAction } from "@/app/actions";
import { IconEye, IconKey } from "./icons";
import { Button, cx, inputClass } from "./ui";

export function ViewOnlyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 flex items-start gap-2 rounded-control border border-hairline bg-surface px-3 py-2 text-small text-ink-2">
      <IconEye className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
      <span>{children}</span>
    </p>
  );
}

export function OwnerLink({ subjectId, what }: { subjectId: string; what: "profile" | "startup" }) {
  const seenKey = `patron.ownerLink.${subjectId}`;
  // Starts folded so the server and the first paint agree; unfolds once if this browser hasn't seen it.
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let seen = true;
    try {
      seen = window.localStorage.getItem(seenKey) === "1";
    } catch {}
    if (seen) return;
    const t = setTimeout(() => setOpen(true), 0);
    return () => clearTimeout(t);
  }, [seenKey]);

  const fetchLink = async () => {
    setLoading(true);
    setError(null);
    try {
      setLink((await getOwnerLinkAction(subjectId)).link);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Patron couldn't find your edit link. Reload the page and try again.");
    } finally {
      setLoading(false);
    }
  };
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Your browser didn't let Patron copy it. Select the link and copy it yourself.");
    }
  };
  const done = () => {
    try {
      window.localStorage.setItem(seenKey, "1");
    } catch {}
    setOpen(false);
    setLink(null);
    setCopied(false);
  };

  if (!open) {
    return (
      <div className="mb-2 flex justify-end">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-label font-medium text-ink-3 underline decoration-line underline-offset-2 hover:text-ink">
          <IconKey className="size-3" />
          Copy your edit link
        </button>
      </div>
    );
  }

  return (
    <div className="day mb-4 rounded-card border border-hairline bg-surface p-4">
      <p className="flex items-center gap-1.5 text-small font-semibold text-ink">
        <IconKey className="size-3.5 text-ink-3" />
        Save your edit link
      </p>
      <p className="mt-1 max-w-[680px] text-small text-ink-2">
        This browser remembers that the {what} is yours. Your edit link opens it in any other browser, and it&apos;s the way back in if you clear your cookies. Anyone with the link can change your {what}, so keep it to yourself.
      </p>
      {link ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Your edit link" className={cx(inputClass, "min-w-0 flex-1 font-mono text-label")} />
          <Button size="sm" variant="primary" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-small text-rust">{error}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {link ? null : (
          <Button size="sm" variant="secondary" disabled={loading} onClick={fetchLink}>
            {loading ? "Getting your link" : "Show my edit link"}
          </Button>
        )}
        <Button size="sm" variant="quiet" onClick={done}>
          {link ? "Done" : "Not now"}
        </Button>
      </div>
    </div>
  );
}
