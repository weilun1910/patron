/**
 * When a replay band counts as on screen, so it can start by itself and stop when nobody can see it.
 *
 * It starts once about half of it shows, or once it fills half the window's height (a band taller than a phone's
 * screen never shows half of itself). It stops only when it is nearly gone, so a small scroll in between changes
 * nothing. When someone asked for it (picked its tab, or followed a link that jumps to it), a little of it is enough.
 */
export const START_SHARE = 0.45;
export const START_OF_WINDOW = 0.5;
export const GONE_SHARE = 0.2;
export const GONE_OF_WINDOW = 0.25;
export const ASKED_SHARE = 0.15;

/** What is seen of a band: the share of its own height that shows, that height in pixels, and the window's height. */
export interface Seen {
  share: number;
  shows: number;
  window: number;
}

/** True: on screen, start or carry on. False: gone, pause. Null: in between, so leave it as it was. */
export function bandOnScreen(seen: Seen, asked = false): boolean | null {
  if (asked ? seen.share >= ASKED_SHARE : seen.share >= START_SHARE || seen.shows >= seen.window * START_OF_WINDOW) return true;
  if (seen.share < GONE_SHARE && seen.shows < seen.window * GONE_OF_WINDOW) return false;
  return null;
}
