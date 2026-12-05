/** 시드 고정 난수 (같은 시드 → 같은 마을). [0, 1) */
export type Rand = () => number;

export function mulberry32(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** [min, max] 정수 */
export function randInt(rand: Rand, min: number, max: number): number {
  return min + Math.floor(rand() * (max - min + 1));
}

export function pick<T>(rand: Rand, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)]!;
}

/** 가중치 뽑기 */
export function weighted<T extends string>(rand: Rand, weights: Readonly<Record<T, number>>): T {
  const entries = Object.entries(weights) as Array<[T, number]>;
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r < 0) return k;
  }
  return entries[entries.length - 1]![0];
}

/**
 * 1차원 값 노이즈 (0~1): step칸마다 난수 하나, 사이는 코사인 보간. 경계선을 울퉁불퉁하게 만든다
 */
export function valueNoise1D(rand: Rand, length: number, step: number): number[] {
  const points = Array.from({ length: Math.ceil(length / step) + 2 }, () => rand());
  return Array.from({ length }, (_, i) => {
    const k = Math.floor(i / step);
    const t = (i % step) / step;
    const s = (1 - Math.cos(t * Math.PI)) / 2;
    return points[k]! * (1 - s) + points[k + 1]! * s;
  });
}
