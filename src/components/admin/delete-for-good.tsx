"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { IconTrash } from "@/components/icons";
import { Arrive, Raised } from "@/components/kit";
import { Button, Heading, inputClass } from "@/components/ui";
import { ErrorNote } from "@/components/ui-client";
import { deleteForGoodAction } from "./actions";

/** Offered only on a removed row. The name has to be typed before the button works. */
export function DeleteForGood({ id, name, goes, stays, reseed }: { id: string; name: string; goes: string; stays: string[]; reseed: string | null }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const matches = typed.trim().replace(/\s+/g, " ") === name.trim().replace(/\s+/g, " ");

  const run = () =>
    start(async () => {
      setError(null);
      try {
        await deleteForGoodAction(id, typed);
        router.push("/admin/removed");
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      }
    });

  // What goes and what stays on the left, the name to type on the right. One under the other on a phone.
  return (
    <Arrive>
      <Raised as="section" className="p-5 sm:p-6">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-end">
          <div>
            <Heading className="flex items-center gap-2">
              <IconTrash className="size-4 text-rust" />
              Delete for good
            </Heading>
            <p className="mt-2 max-w-[680px] text-small text-ink">{goes}</p>
            {stays.map((s) => (
              <p key={s} className="mt-1.5 max-w-[680px] text-small text-ink-2">
                {s}
              </p>
            ))}
            {reseed ? <p className="mt-1.5 max-w-[680px] text-small text-ink-2">{reseed}</p> : null}
          </div>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (matches && !pending) run();
            }}
          >
            <label className="block min-w-0 sm:flex-1">
              <span className="mb-1.5 block text-small font-medium text-ink">
                Type <span className="font-semibold">{name}</span> to confirm
              </span>
              <input className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-label={`Type ${name} to confirm`} />
            </label>
            <Button type="submit" variant="danger" disabled={!matches || pending} className="border border-rust/40">
              {pending ? "Deleting" : "Delete for good"}
            </Button>
          </form>
        </div>
        <ErrorNote>{error}</ErrorNote>
      </Raised>
    </Arrive>
  );
}
