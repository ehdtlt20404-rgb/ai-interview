import { render, screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppRoutes } from '../App';
import type { InterviewStats, LlmStats, TierStat } from '../api/types';
import { totalsByOp } from '../lib/llmTotals';
import { api } from '../test/fixtures';
import { server } from '../test/server';

const ZERO_LEVELS = { L0: 0, L1: 0, L2: 0, L3: 0, L4: 0 };

function tier(t: Partial<TierStat> & Pick<TierStat, 'tier'>): TierStat {
  return {
    interviews: 0,
    finished: 0,
    avgTotal: null,
    passRate: null,
    avgFollowUps: 0,
    classifiedAnswers: 0,
    levelDistribution: ZERO_LEVELS,
    ...t,
  };
}

const INTERVIEW_STATS: InterviewStats = {
  days: 30,
  from: '2026-11-05',
  tiers: [
    tier({ tier: 'STARTUP' }),
    tier({ tier: 'SME', interviews: 4, finished: 2, avgTotal: 65, passRate: 0.5 }),
    tier({ tier: 'SI' }),
    tier({ tier: 'MID', interviews: 1, finished: 1, avgTotal: 80, passRate: 1 }),
    tier({ tier: 'LARGE', interviews: 2, finished: 2, avgTotal: 42.5, passRate: 0 }),
  ],
};

const LLM_STATS: LlmStats = {
  days: 7,
  from: '2026-11-28',
  rows: [
    { date: '2026-12-04', op: 'answer', calls: 3, inTok: 3000, outTok: 600, avgMs: 1000, failures: 1, truncated: 0 },
    { date: '2026-12-04', op: 'finish', calls: 1, inTok: 9000, outTok: 4000, avgMs: 12000, failures: 0, truncated: 1 },
    { date: '2026-12-03', op: 'answer', calls: 1, inTok: 1000, outTok: 200, avgMs: 3000, failures: 0, truncated: 0 },
    { date: '2026-12-03', op: 'reevaluate', calls: 2, inTok: 18000, outTok: 8000, avgMs: 10000, failures: 0, truncated: 0 },
  ],
};

function renderStats(interviews: InterviewStats = INTERVIEW_STATS, llm: LlmStats = LLM_STATS) {
  const queries: string[] = [];
  server.use(
    api.statsInterviews((q) => {
      queries.push(`interviews?${q}`);
      return HttpResponse.json(interviews);
    }),
    api.statsLlm((q) => {
      queries.push(`llm?${q}`);
      return HttpResponse.json(llm);
    }),
  );
  render(
    <MemoryRouter initialEntries={['/stats']}>
      <AppRoutes />
    </MemoryRouter>,
  );
  return queries;
}

const widthOf = (tierCode: string, label: string) =>
  within(screen.getByTestId(`tier-${tierCode}`)).getByTestId(`bar-${label}`).style.width;

describe('StatsPage', () => {
  it('rendersTierStatsBars', async () => {
    const queries = renderStats();
    await screen.findByTestId('tier-SME');

    expect(queries.sort()).toEqual(['interviews?days=30', 'llm?days=7']);
    // 면접 수: 최댓값(SME 4회) 대비, 평균 점수: 100점 대비, 합격률: %
    expect(widthOf('SME', '면접 수')).toBe('100%');
    expect(widthOf('LARGE', '면접 수')).toBe('50%');
    expect(widthOf('MID', '면접 수')).toBe('25%');
    expect(widthOf('SME', '평균 점수')).toBe('65%');
    expect(widthOf('LARGE', '평균 점수')).toBe('42.5%');
    expect(widthOf('SME', '합격률')).toBe('50%');
    expect(widthOf('MID', '합격률')).toBe('100%');
    expect(widthOf('LARGE', '합격률')).toBe('0%');

    const sme = within(screen.getByTestId('tier-SME'));
    expect(sme.getByText('중소기업')).toBeInTheDocument();
    expect(sme.getByText('4회')).toBeInTheDocument();
    expect(sme.getByText('65점')).toBeInTheDocument();
    expect(sme.getByText('50%')).toBeInTheDocument();
    // 면접 없는 tier: 막대 0, 값 "-"
    const startup = within(screen.getByTestId('tier-STARTUP'));
    expect(widthOf('STARTUP', '평균 점수')).toBe('0%');
    expect(startup.getAllByText('-')).toHaveLength(2);
  });

  it('rendersLlmTotalsByOp', async () => {
    renderStats();
    const answer = within(await screen.findByTestId('op-answer'));

    // answer: 두 날짜 합산, 평균 ms는 호출 수 가중 평균 (3×1000 + 1×3000) / 4 = 1500
    expect(answer.getAllByRole('cell').map((c) => c.textContent)).toEqual(['answer', '4', '1,500', '4,000', '800', '1', '0']);
    const finish = within(screen.getByTestId('op-finish'));
    expect(finish.getAllByRole('cell').map((c) => c.textContent)).toEqual(['finish', '1', '12,000', '9,000', '4,000', '0', '1']);
    expect(screen.getByTestId('op-reevaluate')).toBeInTheDocument();
  });

  it('emptyLlmRows_showsNoCallsMessage', async () => {
    renderStats(INTERVIEW_STATS, { days: 7, from: '2026-11-28', rows: [] });

    expect(await screen.findByText('기간 내 호출 기록이 없습니다.')).toBeInTheDocument();
  });

  it('backendDown_showsBackendMessage', async () => {
    server.use(
      api.statsInterviews(() => new HttpResponse('<html>502</html>', { status: 502 })),
      api.statsLlm(() => HttpResponse.json(LLM_STATS)),
    );
    render(
      <MemoryRouter initialEntries={['/stats']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('백엔드 서버에 연결할 수 없습니다');
  });

  it('totalsByOp_sortsByOpAndWeightsAverage', () => {
    expect(totalsByOp(LLM_STATS.rows).map((t) => [t.op, t.calls, t.avgMs])).toEqual([
      ['answer', 4, 1500],
      ['finish', 1, 12000],
      ['reevaluate', 2, 10000],
    ]);
    expect(totalsByOp([])).toEqual([]);
  });
});
