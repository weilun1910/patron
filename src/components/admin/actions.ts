/**
 * The admin actions client components call. Each runs the server action of the same name and throws its problem
 * as an ordinary error, so useAct can show the message (the same step as src/app/actions.ts).
 */
import { type Failed, isFailed } from "@/lib/action-result";
import * as server from "@/app/admin/actions";

function unwrap<A extends unknown[], T>(action: (...args: A) => Promise<T | Failed>) {
  return async (...args: A): Promise<T> => {
    const value = await action(...args);
    if (isFailed(value)) throw new Error(value.failed);
    return value;
  };
}

export const removeAction = unwrap(server.removeAction);
export const putBackAction = unwrap(server.putBackAction);
export const deleteForGoodAction = unwrap(server.deleteForGoodAction);
export const openWorkspaceAction = unwrap(server.openWorkspaceAction);
