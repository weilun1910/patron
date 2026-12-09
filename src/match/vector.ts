/** Small vector helpers. The pool is small, so cosine runs in JS (pgvector is the scale path). */

export function dot(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

export function norm(a: number[]): number {
  return Math.sqrt(dot(a, a));
}

/** Cosine similarity in [-1, 1]. Returns 0 when either vector is empty or all zeros. */
export function cosine(a: number[] | null | undefined, b: number[] | null | undefined): number {
  if (!a || !b || a.length === 0 || b.length === 0) return 0;
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 0;
  return dot(a, b) / (na * nb);
}

/** Indices and scores of the k highest values, highest first. Ties keep the original order (stable). */
export function topK<T>(items: T[], score: (t: T) => number, k: number): Array<{ item: T; score: number }> {
  return items
    .map((item, i) => ({ item, score: score(item), i }))
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .slice(0, Math.max(0, k))
    .map(({ item, score }) => ({ item, score }));
}

/** Linear ramp: maps x from [lo, hi] onto [0, 1], clamped. */
export function ramp(x: number, lo: number, hi: number): number {
  if (hi <= lo) return x >= hi ? 1 : 0;
  return Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
}
