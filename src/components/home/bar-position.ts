/** The bar gradually fills over the film. When a boundary passes underneath, tint the
 * entire bar by the share of it over paper. A small dead zone keeps the lettering
 * steady if the scroll reverses a pixel or two near the contrast threshold. */
export function barPosition(scrollY: number, height: number, bands: { top: number; night: boolean }[], wasDark = false) {
  const fill = Math.max(0, Math.min(1, scrollY / 96));
  let tone: "night" | "page" | undefined;
  for (const band of bands) {
    if (band.top <= 0) {
      tone = band.night ? "night" : "page";
      continue;
    }
    if (band.top >= height) break;
    const covered = 1 - band.top / height;
    const eased = covered * covered * (3 - 2 * covered);
    const paper = band.night ? 1 - eased : eased;
    return { tone, fill, paper, darkInk: paper >= (wasDark ? 0.37 : 0.44) };
  }
  return { tone, fill, paper: null, darkInk: tone === "page" };
}
