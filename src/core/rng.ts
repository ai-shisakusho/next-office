// 再現可能な乱数（mulberry32）。状態は GameState.rng に整数で保持する。
export interface RngHolder { rng: number }

export function next(h: RngHolder): number {
  let t = (h.rng = (h.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rint = (h: RngHolder, lo: number, hi: number) => lo + Math.floor(next(h) * (hi - lo + 1));
export const rfloat = (h: RngHolder, lo: number, hi: number) => lo + next(h) * (hi - lo);
export const chance = (h: RngHolder, p: number) => next(h) < p;
export function pick<T>(h: RngHolder, arr: readonly T[]): T { return arr[Math.floor(next(h) * arr.length)]; }
export function weighted<T>(h: RngHolder, items: { item: T; w: number }[]): T | null {
  const total = items.reduce((s, i) => s + Math.max(0, i.w), 0);
  if (total <= 0) return null;
  let r = next(h) * total;
  for (const i of items) { r -= Math.max(0, i.w); if (r < 0) return i.item; }
  return items[items.length - 1].item;
}
