export const EMPTY_TEXT = '아직 데이터가 없습니다';

/** 비율 0~1 → "40%" */
export const pctText = (r: number | null | undefined) => (r == null ? '-' : `${Math.round(r * 100)}%`);

/** 0~max를 대략 4칸으로 나누는 깔끔한 눈금 */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 1000) / 1000);
  if (ticks[ticks.length - 1]! < max) ticks.push(ticks[ticks.length - 1]! + step);
  return ticks;
}
