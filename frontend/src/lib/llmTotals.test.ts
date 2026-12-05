import { describe, expect, it } from 'vitest';

import type { LlmStatsRow } from '../api/types';
import { totalsByOp } from './llmTotals';

const ROWS: LlmStatsRow[] = [
  { date: '2026-12-04', op: 'answer', calls: 3, inTok: 3000, outTok: 600, avgMs: 1000, failures: 1, truncated: 0 },
  { date: '2026-12-04', op: 'finish', calls: 1, inTok: 9000, outTok: 4000, avgMs: 12000, failures: 0, truncated: 1 },
  { date: '2026-12-03', op: 'answer', calls: 1, inTok: 1000, outTok: 200, avgMs: 3000, failures: 0, truncated: 0 },
  { date: '2026-12-03', op: 'reevaluate', calls: 2, inTok: 18000, outTok: 8000, avgMs: 10000, failures: 0, truncated: 0 },
];

describe('totalsByOp', () => {
  it('totalsByOp_sortsByOpAndWeightsAverage', () => {
    expect(totalsByOp(ROWS).map((t) => [t.op, t.calls, t.avgMs])).toEqual([
      ['answer', 4, 1500],
      ['finish', 1, 12000],
      ['reevaluate', 2, 10000],
    ]);
    expect(totalsByOp([])).toEqual([]);
  });
});
