"use client";

/**
 * Paste a job link or the posting itself. Patron reads it into a role draft, which takes up to a minute,
 * so the button area becomes a calm reading state while it works.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { draftRoleAction } from "@/app/actions";
import { GENERIC } from "@/lib/action-result";
import { Button, TextArea, TextInput } from "../ui";
import { ErrorNote, Segmented, Working, fade, useAct } from "../ui-client";

type Mode = "url" | "text";

/** Service errors written for people pass through. Anything that reads like a stack trace gets a plain line. */
function friendly(error: string | null, mode: Mode): string | null {
  if (!error) return null;
  const technical = /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|abort|timeout|status \d{3}|\b[45]\d\d\b|Server Components|unexpected|undefined|TypeError|JSON/i.test(error);
  if (!technical && error !== GENERIC && /[.?]$/.test(error.trim())) return error;
  return mode === "url"
    ? "Patron couldn't open that page. Some job boards block reading from outside, so paste the text of the posting instead."
    : "Patron couldn't read that posting just now. Try again in a moment.";
}

export function NewRoleForm({ startupId }: { startupId: string }) {
  const router = useRouter();
  const [act, busy, error] = useAct();
  const [mode, setMode] = useState<Mode>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [errorFor, setErrorFor] = useState<Mode | null>(null);
  const working = busy || leaving;
  const shownError = errorFor === mode ? error : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setProblem(null);
    setErrorFor(mode);
    let input: { url?: string; text?: string };
    if (mode === "url") {
      let link = url.trim();
      if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
      try {
        const u = new URL(link);
        if (!u.host.includes(".")) throw new Error("no host");
        input = { url: u.toString() };
      } catch {
        return setProblem("That doesn't look like a link. Paste the whole address of the job post.");
      }
    } else {
      const body = text.trim();
      if (body.length < 120) return setProblem("Paste the whole posting, not just the title. A few paragraphs is plenty.");
      input = { text: body };
    }
    act(
      () => draftRoleAction(startupId, input),
      ({ id }) => {
        setLeaving(true);
        router.push(`/startup/${startupId}/roles/${id}`);
      },
    );
  };

  return (
    <form onSubmit={submit} noValidate>
      <Segmented
        value={mode}
        onChange={(m) => {
          setMode(m);
          setProblem(null);
        }}
        options={[
          { value: "url", label: "A link" },
          { value: "text", label: "The text" },
        ]}
      />
      <div className="mt-4">
        {mode === "url" ? (
          <TextInput
            autoFocus
            value={url}
            disabled={working}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://jobs.ashbyhq.com/your-company/..."
            inputMode="url"
            aria-label="Link to the job post"
            className="h-11"
          />
        ) : (
          <TextArea
            autoFocus
            value={text}
            disabled={working}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the posting: what the role is, what the person will do, and what you're looking for."
            aria-label="Text of the job post"
            className="min-h-48 sm:min-h-[280px]"
          />
        )}
        {mode === "url" ? <p className="mt-2 text-label text-ink-3">Most job boards work, like Ashby, Greenhouse, Lever or your own careers page. If a page won&apos;t open, paste the text instead.</p> : null}
        <p className="mt-2 text-label text-ink-3">Any role at a tech startup works, like a founding engineer, product designer, growth lead or operations hire.</p>
      </div>

      <ErrorNote>{problem ?? (working ? null : friendly(shownError, mode))}</ErrorNote>
      {!problem && !working && shownError && mode === "url" ? (
        <button type="button" onClick={() => setMode("text")} className="mt-2 text-small font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
          Paste the text instead
        </button>
      ) : null}

      <div className="mt-5">
        <AnimatePresence mode="wait" initial={false}>
          {working ? (
            <motion.div key="reading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} aria-live="polite">
              <Working>Reading the posting and turning it into things a person has done.</Working>
              <div className="mt-4 divide-y divide-hairline rounded-control bg-floor" aria-hidden>
                {[92, 78, 85, 64].map((w, i) => (
                  <div key={i} className="flex min-h-10 items-center gap-3 px-3">
                    <span className="size-4 shrink-0 rounded-full bg-line" />
                    <span className="reading h-2.5 rounded-full bg-line" style={{ width: `${w}%`, animationDelay: `${i * 0.18}s` }} />
                  </div>
                ))}
              </div>
              <p className="mt-3 text-label text-ink-3">This usually takes under a minute.</p>
            </motion.div>
          ) : (
            <motion.div key="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
              <Button type="submit" variant="primary" size="lg" disabled={mode === "url" ? !url.trim() : !text.trim()}>
                Read the posting
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </form>
  );
}
