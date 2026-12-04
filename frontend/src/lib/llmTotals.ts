import type { LlmStatsRow } from '../api/types';

export interface OpTotal {
  op: string;
  calls: number;
  /** 일별 평균 ms를 호출 수로 가중 평균 */
  avgMs: number;
  inTok: number;
  outTok: number;
  failures: number;
  truncated: number;
}

/** 일별·op별 행을 op별로 합친다 (op 이름순) */
export function totalsByOp(rows: LlmStatsRow[]): OpTotal[] {
  const map = new Map<string, OpTotal & { msSum: number }>();
  for (const r of rows) {
    const t = map.get(r.op) ?? { op: r.op, calls: 0, avgMs: 0, inTok: 0, outTok: 0, failures: 0, truncated: 0, msSum: 0 };
    t.calls += r.calls;
    t.msSum += r.avgMs * r.calls;
    t.inTok += r.inTok;
    t.outTok += r.outTok;
    t.failures += r.failures;
    t.truncated += r.truncated;
    map.set(r.op, t);
  }
  return [...map.values()]
    .sort((a, b) => a.op.localeCompare(b.op))
    .map(({ msSum, ...t }) => ({ ...t, avgMs: t.calls === 0 ? 0 : Math.round(msSum / t.calls) }));
}
