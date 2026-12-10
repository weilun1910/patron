"use client";

import { useId, useState } from "react";
import { closeRoleAction, reopenRoleAction } from "@/app/actions";
import type { Role } from "@/core/types";
import { Button } from "../ui";
import { ErrorNote, useAct } from "../ui-client";

export function CloseRole({ roleId, status }: { roleId: string; status: Role["status"] }) {
  const [act, busy, error] = useAct();
  const [confirming, setConfirming] = useState(false);
  const hintId = useId();
  const closed = status === "closed";
  const showConfirm = confirming && !closed;

  function submit() {
    if (!closed && !confirming) return setConfirming(true);
    act(() => closed ? reopenRoleAction(roleId) : closeRoleAction(roleId), () => setConfirming(false));
  }

  return (
    <div>
      {showConfirm && <p id={hintId} className="mb-2 text-small text-ink-2">Closing withdraws unanswered intro requests.</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={showConfirm ? "danger" : "secondary"} disabled={busy}
          aria-describedby={showConfirm ? hintId : undefined} onClick={submit}>
          {closed ? (busy ? "Reopening" : "Reopen") : busy ? "Closing" : showConfirm ? "Confirm close" : "Close this role"}
        </Button>
        {showConfirm && <Button size="sm" variant="quiet" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>}
      </div>
      <div aria-live="polite"><ErrorNote>{error}</ErrorNote></div>
    </div>
  );
}
