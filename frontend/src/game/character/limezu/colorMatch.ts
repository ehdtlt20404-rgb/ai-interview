/** '#RRGGBB' 두 색의 RGB 거리 제곱 */
export function colorDistance(a: string, b: string): number {
  const p = (h: string, i: number) => Number.parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  let d = 0;
  for (let i = 0; i < 3; i++) d += (p(a, i) - p(b, i)) ** 2;
  return d;
}

/** 후보 중 target 색과 가장 가까운 것 (동점이면 앞의 것) */
export function nearestByColor<T>(target: string, candidates: readonly T[], colorOf: (c: T) => string | null | undefined): T {
  let best = candidates[0] as T;
  let bestD = Infinity;
  for (const c of candidates) {
    const color = colorOf(c);
    if (!color) continue;
    const d = colorDistance(target, color);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}
