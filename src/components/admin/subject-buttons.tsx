"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { IconArrowLeft, IconArrowUpRight, IconMinus } from "@/components/icons";
import { Button, cx } from "@/components/ui";
import { ErrorNote, useAct } from "@/components/ui-client";
import { openWorkspaceAction, putBackAction, removeAction } from "./actions";

/** Takes a student or startup off Patron. It can be put back, so it doesn't ask first. */
export function RemoveButton({ id, name, size = "sm", className }: { id: string; name: string; size?: "sm" | "md"; className?: string }) {
  const [run, pending, error] = useAct();
  return (
    <div className={cx("flex flex-col items-end", className)}>
      <Button variant="secondary" size={size} disabled={pending} onClick={() => run(() => removeAction(id))} aria-label={`Remove ${name}`}>
        <IconMinus className="size-3.5" />
        {pending ? "Removing" : "Remove"}
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

export function PutBackButton({ id, name, size = "sm", className }: { id: string; name: string; size?: "sm" | "md"; className?: string }) {
  const [run, pending, error] = useAct();
  return (
    <div className={cx("flex flex-col items-end", className)}>
      <Button variant="secondary" size={size} disabled={pending} onClick={() => run(() => putBackAction(id))} aria-label={`Put back ${name}`}>
        <IconArrowLeft className="size-3.5" />
        {pending ? "Putting back" : "Put back"}
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/**
 * Opens the profile or startup as its owner sees it. Online with the owner check on, the server gives this browser edit
 * rights to it and logs the open; anywhere else it just goes there.
 */
export function OpenWorkspaceButton({ id, label, size = "md" }: { id: string; label: string; size?: "sm" | "md" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end">
      <Button
        variant="secondary"
        size={size}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              const { path } = await openWorkspaceAction(id);
              router.push(path);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
            }
          })
        }
      >
        <IconArrowUpRight className="size-3.5" />
        {pending ? "Opening" : label}
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
