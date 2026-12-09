/**
 * What the top bar stands on, which decides its tone (src/components/top-bar.tsx).
 *
 * - "night": the dark ground. Every inner page opens on it, so the bar is night everywhere inside the app.
 * - "page": the paper bar the app had before. Only the home page gets it, and the home page then tones the bar
 *   itself as its film and its bands pass under it (src/components/home/home.css).
 * - "film": over the home page's film, where the bar is see-through. Nothing returns it yet. It is here for the
 *   home page to move to.
 *
 * The bar is drawn by the root layout, which every route shares, so the tone comes from the path. A page never has
 * to ask for it.
 */
export type BarTone = "page" | "night" | "film";

export function barTone(pathname: string): BarTone {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "");
  return path === "" ? "page" : "night";
}
