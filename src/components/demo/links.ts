/** Where the demo's links go. Every one stays under /demo, so nothing here can open a signed-in page. */
import type { DemoPerson } from "./graph";
import { waitingOnMaya, type DemoState } from "./state";

export type DemoRole = "student" | "startup" | "ocs";

export function demoHref(role: DemoRole, tab: string, person: DemoPerson, item?: string): string {
  const query = new URLSearchParams({ tab, person });
  if (item) query.set("item", item);
  return `/demo/${role}?${query.toString()}`;
}

/**
 * Where picking a student in "Viewing as" leads. While a request is waiting on Maya it opens Maya's intros, whoever was being viewed,
 * because she is the one who can answer it. Otherwise it keeps the student the visitor had open.
 */
export function studentEntry(state: DemoState, person: DemoPerson): string {
  return waitingOnMaya(state).length > 0 ? demoHref("student", "intros", "maya") : `/demo/student?person=${person}`;
}
