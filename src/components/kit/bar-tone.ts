/**
 * What the top bar stands on, which decides its tone (src/components/top-bar.tsx).
 *
 * - "night": the dark ground. Every inner page opens on it, so the bar is night everywhere inside the app.
 * - "page": the paper bar the app had before. Only the home page still uses it, until its film hero lands.
 * - "film": over the home page's film, where the bar is see-through. Nothing returns it yet. The film page still
 *   tones the bar from its own CSS (src/components/home/home.css), and this is here for it to move to.
 *
 * The bar is drawn by the root layout, which every route shares, so the tone comes from the path. A page never has
 * to ask for it.
 */
export type BarTone = "page" | "night" | "film";

/** Routes that keep the paper bar: the home page, and the test page for its film hero, which tones the bar itself. */
const PAPER = ["/", "/home-film"];

export function barTone(pathname: string): BarTone {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return PAPER.some((p) => path === p || (p !== "/" && path.startsWith(p + "/"))) ? "page" : "night";
}
