/** 대시보드 기간: 7일 / 30일 / 전체(0). URL ?days=7|30|all (30은 생략) */
export const PERIODS = [7, 30, 0] as const;
export type Period = (typeof PERIODS)[number];

export function parsePeriod(v: string | null): Period {
  if (v === 'all') return 0;
  return v === '7' ? 7 : 30;
}

export const periodLabel = (p: Period) => (p === 0 ? '전체' : `${p}일`);
