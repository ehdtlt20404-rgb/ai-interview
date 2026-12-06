import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { AppRoutes } from '../App';
import type { GroupStat, InterviewSummary, LlmDaily, LlmStats, StatsBreakdown, StatsLevels, StatsOverview } from '../api/types';
import { EMPTY_TEXT } from './charts';
import { companiesIn, companyHandlers } from '../test/companies';
import { api, detail, errorResponse, loggedInAdmin, loggedOutAdmin, page, summary } from '../test/fixtures';
import { server } from '../test/server';

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

function renderAt(path: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <Routes>
        <Route path="*" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>,
  );
  return { user };
}

const location = () => screen.getByTestId('location').textContent;

function group(g: Partial<GroupStat> & Pick<GroupStat, 'key' | 'label'>): GroupStat {
  return { interviews: 0, finished: 0, avgTotal: null, passRate: null, ...g };
}

const histogram = (counts: number[]) => counts.map((count, i) => ({ from: i * 10, to: i === 9 ? 100 : i * 10 + 9, count }));

const OVERVIEW: StatsOverview = {
  days: 30,
  from: '2026-11-07',
  total: 7,
  finished: 5,
  avgTotal: 61.4,
  passRate: 0.4,
  passScore: 70,
  histogram: histogram([0, 0, 0, 1, 1, 1, 0, 1, 1, 0]),
  daily: [
    { date: '2026-12-04', finished: 2, inProgress: 1 },
    { date: '2026-12-05', finished: 0, inProgress: 0 },
    { date: '2026-12-06', finished: 3, inProgress: 1 },
  ],
};

const BREAKDOWN: StatsBreakdown = {
  days: 30,
  from: '2026-11-07',
  tiers: [
    group({ key: 'STARTUP', label: '스타트업' }),
    group({ key: 'SME', label: '중소기업', interviews: 4, finished: 2, avgTotal: 65, passRate: 0.5 }),
    group({ key: 'SI', label: 'SI/SM' }),
    group({ key: 'MID', label: '중견기업', interviews: 1, finished: 1, avgTotal: 80, passRate: 1 }),
    group({ key: 'LARGE', label: '대기업·IT대기업', interviews: 2, finished: 2, avgTotal: 42.5, passRate: 0 }),
  ],
  regions: [
    group({ key: 'pangyo', label: '판교', interviews: 3, finished: 2, avgTotal: 70, passRate: 0.5 }),
    group({ key: 'guro', label: '구로·가산', interviews: 1, finished: 1, avgTotal: 55, passRate: 0 }),
    group({ key: 'busan', label: '부산 센텀' }),
  ],
  domains: [
    group({ key: 'WEB_BACKEND', label: '웹 백엔드', interviews: 2, finished: 2, avgTotal: 81.5, passRate: 1 }),
    group({ key: 'GAME', label: '게임' }),
  ],
};

const NO_FOLLOW_UPS: StatsLevels['followUps'] = (['STARTUP', 'SME', 'SI', 'MID', 'LARGE'] as const).map((tier) => ({
  tier,
  interviews: 0,
  followUps: 0,
  avgFollowUps: 0,
}));

function levelsFor(counts: number[], tier: StatsLevels['tier'] = null): StatsLevels {
  const total = counts.reduce((x, y) => x + y, 0);
  return {
    days: 30,
    from: '2026-11-07',
    tier,
    classified: total,
    levels: (['L0', 'L1', 'L2', 'L3', 'L4'] as const).map((level, i) => ({
      level,
      count: counts[i] ?? 0,
      ratio: total ? (counts[i] ?? 0) / total : 0,
    })),
    followUps: [
      { tier: 'STARTUP', interviews: 0, followUps: 0, avgFollowUps: 0 },
      { tier: 'SME', interviews: 4, followUps: 2, avgFollowUps: 0.5 },
      { tier: 'SI', interviews: 0, followUps: 0, avgFollowUps: 0 },
      { tier: 'MID', interviews: 1, followUps: 0, avgFollowUps: 0 },
      { tier: 'LARGE', interviews: 2, followUps: 3, avgFollowUps: 1.5 },
    ],
  };
}

const LLM_DAILY: LlmDaily = {
  days: 30,
  from: '2026-11-07',
  daily: [
    { date: '2026-12-05', calls: 4, inTok: 12000, outTok: 4600 },
    { date: '2026-12-06', calls: 2, inTok: 3000, outTok: 600 },
  ],
  ops: [
    { op: 'answer', calls: 4, avgMs: 1500, failures: 1, truncated: 0, failureRate: 0.25, truncatedRate: 0 },
    { op: 'finish', calls: 2, avgMs: 12000, failures: 0, truncated: 1, failureRate: 0, truncatedRate: 0.5 },
  ],
};

/** 대시보드 4개 API. 받은 "API?쿼리"를 기록한다 */
function dashboardBackend(
  data: { overview?: StatsOverview; breakdown?: StatsBreakdown; llm?: LlmDaily; levels?: (q: URLSearchParams) => StatsLevels } = {},
) {
  const queries: string[] = [];
  server.use(
    api.adminStatsOverview((q) => {
      queries.push(`overview?${q}`);
      return HttpResponse.json(data.overview ?? OVERVIEW);
    }),
    api.adminStatsBreakdown((q) => {
      queries.push(`breakdown?${q}`);
      return HttpResponse.json(data.breakdown ?? BREAKDOWN);
    }),
    api.adminStatsLlmDaily((q) => {
      queries.push(`llm?${q}`);
      return HttpResponse.json(data.llm ?? LLM_DAILY);
    }),
    api.adminStatsLevels((q) => {
      queries.push(`levels?${q}`);
      return HttpResponse.json(data.levels ? data.levels(q) : levelsFor([1, 2, 1, 0, 0]));
    }),
  );
  return queries;
}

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

const ALL: InterviewSummary[] = [
  summary({ id: 'a', companyTier: 'SME', companyName: '알파', total: 82, pass: true, createdAt: '2026-12-04T15:20:00.1', companyId: 'guro-web-backend-sme-1', domain: 'WEB_BACKEND', regionId: 'guro' }),
  summary({ id: 'b', companyTier: 'SME', companyName: null, total: 55, pass: false }),
  summary({ id: 'c', companyTier: 'LARGE', companyName: '베타', career: 'Y3_5', total: 74, pass: true }),
  summary({ id: 'd', companyTier: 'MID', status: 'IN_PROGRESS', total: null, pass: null }),
];

/** 백엔드처럼 tier·pass로 거른 목록을 돌려주고, 받은 쿼리를 기록한다 */
function listBackend(rows: InterviewSummary[] = ALL) {
  const queries: string[] = [];
  server.use(
    api.adminInterviews((q) => {
      queries.push(q.toString());
      const t = q.get('tier');
      const pass = q.get('pass');
      return HttpResponse.json(page(rows.filter((r) => (!t || r.companyTier === t) && (!pass || String(r.pass) === pass))));
    }),
  );
  return queries;
}

const rowIds = () => screen.queryAllByTestId(/^history-row-/).map((el) => el.dataset.testid?.replace('history-row-', ''));

describe('관리자 가드·로그인', () => {
  it('adminGuardRedirectsToLoginOn401', async () => {
    server.use(loggedOutAdmin(), ...companyHandlers);
    renderAt('/admin/interviews?tier=SME');

    expect(await screen.findByRole('heading', { name: '관리자 로그인' })).toBeInTheDocument();
    // 돌아올 곳을 기억한다
    expect(location()).toBe(`/admin/login?next=${encodeURIComponent('/admin/interviews?tier=SME')}`);
    // 관리자 화면에는 게임 상단 메뉴가 없다 (AppRoutes만 렌더해도 메뉴 링크 없음)
    expect(screen.queryByRole('link', { name: '대시보드' })).not.toBeInTheDocument();
  });

  it('loginShowsGenericErrorAndRateLimitMessage', async () => {
    let attempt = 0;
    server.use(
      loggedOutAdmin(),
      api.adminLogin(() => {
        attempt++;
        return attempt === 1
          ? errorResponse(401, 'INVALID_CREDENTIALS', '서버 문구')
          : errorResponse(429, 'TOO_MANY_ATTEMPTS', '서버 문구');
      }),
    );
    const { user } = renderAt('/admin/login');
    await user.type(await screen.findByLabelText('아이디'), 'admin');
    await user.type(screen.getByLabelText('비밀번호'), 'wrong');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('아이디 또는 비밀번호가 올바르지 않습니다');
    // 실패하면 비밀번호 칸을 비운다
    expect(screen.getByLabelText('비밀번호')).toHaveValue('');

    await user.type(screen.getByLabelText('비밀번호'), 'wrong-again');
    await user.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('잠시 후 다시 시도하세요'));
    expect(location()).toBe('/admin/login');
  });

  it('loginSucceedsAndGoesToNext', async () => {
    let loggedIn = false;
    const bodies: unknown[] = [];
    server.use(
      api.adminMe(() =>
        loggedIn
          ? HttpResponse.json({ authenticated: true, username: 'admin' })
          : errorResponse(401, 'UNAUTHORIZED', '로그인이 필요합니다'),
      ),
      api.adminLogin((body) => {
        bodies.push(body);
        loggedIn = true;
        return HttpResponse.json({ authenticated: true, username: 'admin' });
      }),
      api.adminStatsLlm(() => HttpResponse.json(LLM_STATS)),
    );
    const { user } = renderAt(`/admin/login?next=${encodeURIComponent('/admin/llm')}`);
    await user.type(await screen.findByLabelText('아이디'), 'admin');
    await user.type(screen.getByLabelText('비밀번호'), 'pw-1234');
    await user.click(screen.getByRole('button', { name: '로그인' }));

    expect(await screen.findByRole('heading', { name: 'LLM 사용량' })).toBeInTheDocument();
    expect(location()).toBe('/admin/llm');
    expect(bodies).toEqual([{ username: 'admin', password: 'pw-1234' }]);
    expect(screen.getByTestId('admin-username')).toHaveTextContent('admin');
  });

  it('loginIgnoresExternalNext', async () => {
    server.use(loggedInAdmin());
    dashboardBackend();
    renderAt(`/admin/login?next=${encodeURIComponent('https://evil.example/')}`);
    // 이미 로그인돼 있으면 바로 이동, 바깥 주소는 무시하고 대시보드로
    expect(await screen.findByRole('heading', { name: '대시보드' })).toBeInTheDocument();
    expect(location()).toBe('/admin');
  });

  it('logoutReturnsToLogin', async () => {
    let loggedIn = true;
    server.use(
      api.adminMe(() =>
        loggedIn
          ? HttpResponse.json({ authenticated: true, username: 'admin' })
          : errorResponse(401, 'UNAUTHORIZED', '로그인이 필요합니다'),
      ),
      api.adminLogout(() => {
        loggedIn = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    dashboardBackend();
    const { user } = renderAt('/admin');
    await screen.findByRole('heading', { name: '대시보드' });

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    expect(await screen.findByRole('heading', { name: '관리자 로그인' })).toBeInTheDocument();
    expect(location()).toBe('/admin/login');
  });

  it('legacyHistoryRouteRedirectsToAdmin', async () => {
    server.use(loggedInAdmin(), ...companyHandlers);
    dashboardBackend();
    const queries = listBackend();
    const first = renderAt('/history?tier=SME');
    expect(await screen.findByRole('heading', { name: '면접 이력' })).toBeInTheDocument();
    expect(location()).toBe('/admin/interviews?tier=SME');
    await waitFor(() => expect(queries).toContain('page=0&size=20&tier=SME'));
    void first;
  });

  it('legacyHistoryDetailAndStatsRoutesRedirect', async () => {
    server.use(
      loggedInAdmin(),
      api.detail(() => HttpResponse.json({ ...detail([{ id: 'q1', answer: '답변' }], 'IN_PROGRESS'), id: 'c' })),
    );
    renderAt('/history/c');
    expect(await screen.findByRole('heading', { name: '면접 상세' })).toBeInTheDocument();
    expect(location()).toBe('/admin/interviews/c');
  });

  it('legacyStatsRouteRedirectsToDashboard', async () => {
    server.use(loggedInAdmin());
    dashboardBackend();
    renderAt('/stats');
    expect(await screen.findByRole('heading', { name: '대시보드' })).toBeInTheDocument();
    expect(location()).toBe('/admin');
  });
});

describe('관리자 대시보드·LLM', () => {
  beforeEach(() => {
    server.use(loggedInAdmin());
  });

  it('dashboardShowsSummaryAndCharts', async () => {
    const queries = dashboardBackend();
    renderAt('/admin');
    expect(await screen.findByTestId('summary-총 면접')).toHaveTextContent('7건');
    expect(screen.getByTestId('summary-완료')).toHaveTextContent('5건');
    expect(screen.getByTestId('summary-평균 점수')).toHaveTextContent('61.4점');
    expect(screen.getByTestId('summary-합격률')).toHaveTextContent('40%');
    await screen.findByText('L1 2건 · 50%');
    expect([...queries].sort()).toEqual(['breakdown?days=30', 'levels?days=30', 'llm?days=30', 'overview?days=30']);

    const values = (name: string) =>
      within(screen.getByRole('img', { name })).getAllByTestId('value-label').map((el) => el.textContent);
    // 일별: 빈 날은 값 글자 없음
    expect(values('일별 면접 수')).toEqual(['3', '4']);
    expect(within(screen.getByRole('img', { name: '점수 분포' })).getAllByTestId('histogram-bucket')).toHaveLength(10);
    expect(values('회사 규모별 합격률')).toEqual(['- · 0건', '50% · 4건', '- · 0건', '100% · 1건', '0% · 2건']);
    expect(values('지역별 면접 수')).toEqual(['3건 · 평균 70점', '1건 · 평균 55점', '0건 · 평균 -']);
    expect(values('분야별 면접 수')).toEqual(['2건 · 평균 81.5점', '0건 · 평균 -']);
    expect(values('회사 규모별 평균 꼬리질문')[4]).toBe('1.5개 · 2건');
    expect(values('LLM 일별 호출 수')).toEqual(['4', '2']);
    expect(values('op별 평균 응답시간')).toEqual(['1,500ms · 실패 25% · 잘림 0%', '12,000ms · 실패 0% · 잘림 50%']);
  });

  it('periodFilterRefetches', async () => {
    const queries = dashboardBackend();
    const { user } = renderAt('/admin');
    await screen.findByText('L1 2건 · 50%');
    expect(screen.getByRole('radio', { name: '30일' })).toHaveAttribute('aria-checked', 'true');

    queries.length = 0;
    await user.click(screen.getByRole('radio', { name: '7일' }));
    await waitFor(() => expect([...queries].sort()).toEqual(['breakdown?days=7', 'levels?days=7', 'llm?days=7', 'overview?days=7']));
    expect(location()).toBe('/admin?days=7');
    expect(await screen.findByRole('radio', { name: '7일' })).toHaveAttribute('aria-checked', 'true');

    queries.length = 0;
    await user.click(screen.getByRole('radio', { name: '전체' }));
    await waitFor(() => expect([...queries].sort()).toEqual(['breakdown?days=0', 'levels?days=0', 'llm?days=0', 'overview?days=0']));
    expect(location()).toBe('/admin?days=all');

    // 레벨 분포의 회사 규모 필터는 levels만 다시 부른다
    await screen.findByText('L1 2건 · 50%');
    queries.length = 0;
    await user.selectOptions(screen.getByLabelText('회사 규모'), 'LARGE');
    await waitFor(() => expect(queries).toEqual(['levels?days=0&tier=LARGE']));
  });

  it('levelTierFilterShowsFilteredDonut', async () => {
    dashboardBackend({
      levels: (q) => (q.get('tier') === 'SME' ? levelsFor([0, 0, 0, 3, 1], 'SME') : levelsFor([1, 2, 1, 0, 0])),
    });
    const { user } = renderAt('/admin');
    expect(await screen.findByText('L1 2건 · 50%')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('회사 규모'), 'SME');
    expect(await screen.findByText('L3 3건 · 75%')).toBeInTheDocument();
    expect(screen.getByText('L4 1건 · 25%')).toBeInTheDocument();
  });

  it('emptyStateShown', async () => {
    const zero = (g: GroupStat): GroupStat => ({ ...g, interviews: 0, finished: 0, avgTotal: null, passRate: null });
    dashboardBackend({
      overview: {
        ...OVERVIEW,
        total: 0,
        finished: 0,
        avgTotal: null,
        passRate: null,
        histogram: histogram(Array<number>(10).fill(0)),
        daily: [{ date: '2026-12-06', finished: 0, inProgress: 0 }],
      },
      breakdown: { ...BREAKDOWN, tiers: BREAKDOWN.tiers.map(zero), regions: BREAKDOWN.regions.map(zero), domains: BREAKDOWN.domains.map(zero) },
      llm: { ...LLM_DAILY, daily: [{ date: '2026-12-06', calls: 0, inTok: 0, outTok: 0 }], ops: [] },
      levels: () => ({ ...levelsFor([0, 0, 0, 0, 0]), followUps: NO_FOLLOW_UPS }),
    });
    renderAt('/admin?days=all');
    expect(await screen.findByTestId('summary-총 면접')).toHaveTextContent('0건');
    expect(screen.getByTestId('summary-평균 점수')).toHaveTextContent('-');
    // 그래프 10개 모두 빈 상태 (일별, 점수, 합격률, 지역, 분야, 레벨, 꼬리질문, LLM 호출·토큰·op)
    await waitFor(() => expect(screen.getAllByText(EMPTY_TEXT)).toHaveLength(10));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('dashboardBackendDown_showsBackendMessage', async () => {
    dashboardBackend();
    server.use(api.adminStatsOverview(() => new HttpResponse('<html>502</html>', { status: 502 })));
    renderAt('/admin');
    expect(await screen.findByRole('alert')).toHaveTextContent('백엔드 서버에 연결할 수 없습니다');
  });

  it('llmUsageShowsTotalsByOp', async () => {
    server.use(api.adminStatsLlm(() => HttpResponse.json(LLM_STATS)));
    renderAt('/admin/llm');
    const answer = within(await screen.findByTestId('op-answer'));
    // answer: 두 날짜 합산, 평균 ms는 호출 수 가중 평균 (3×1000 + 1×3000) / 4 = 1500
    expect(answer.getAllByRole('cell').map((c) => c.textContent)).toEqual(['answer', '4', '1,500', '4,000', '800', '1', '0']);
    const finish = within(screen.getByTestId('op-finish'));
    expect(finish.getAllByRole('cell').map((c) => c.textContent)).toEqual(['finish', '1', '12,000', '9,000', '4,000', '0', '1']);
    expect(screen.getByTestId('op-reevaluate')).toBeInTheDocument();
  });

  it('llmUsageEmpty_showsNoCallsMessage', async () => {
    server.use(api.adminStatsLlm(() => HttpResponse.json({ days: 7, from: '2026-11-28', rows: [] })));
    renderAt('/admin/llm');
    expect(await screen.findByText('기간 내 호출 기록이 없습니다.')).toBeInTheDocument();
  });

  it('sessionExpiredDuringUse_redirectsToLogin', async () => {
    server.use(api.adminStatsLlm(() => errorResponse(401, 'UNAUTHORIZED', '로그인이 필요합니다')));
    renderAt('/admin/llm?days=30');
    expect(await screen.findByRole('heading', { name: '관리자 로그인' })).toBeInTheDocument();
    expect(location()).toBe(`/admin/login?next=${encodeURIComponent('/admin/llm?days=30')}`);
  });
});

describe('관리자 면접 이력', () => {
  beforeEach(() => {
    server.use(loggedInAdmin(), ...companyHandlers);
  });

  it('rendersRowsWithCompanyRegionDomainAndStatus', async () => {
    listBackend();
    renderAt('/admin/interviews');
    await waitFor(() => expect(rowIds()).toEqual(['a', 'b', 'c', 'd']));
    const a = within(screen.getByTestId('history-row-a'));
    expect(a.getByText('2026-12-04 15:20')).toBeInTheDocument();
    expect(a.getByText('알파')).toBeInTheDocument();
    await waitFor(() => expect(a.getByText('구로·가산')).toBeInTheDocument());
    expect(a.getByText('웹 백엔드')).toBeInTheDocument();
    expect(a.getByText('82')).toBeInTheDocument();
    expect(a.getByText('합격')).toBeInTheDocument();
    // 회사명 없으면 티어명, 빠른 모드는 지역·분야 "-"
    const b = within(screen.getByTestId('history-row-b'));
    expect(b.getAllByText('중소기업')).toHaveLength(2);
    expect(b.getByText('불합격')).toBeInTheDocument();
    const d = within(screen.getByTestId('history-row-d'));
    expect(d.getByText('진행 중')).toBeInTheDocument();
    expect(d.getAllByText('-')).toHaveLength(4);
  });

  it('filtersByAllFieldsAndSyncsQueryString', async () => {
    const queries = listBackend();
    const { user } = renderAt('/admin/interviews');
    await waitFor(() => expect(rowIds()).toHaveLength(4));

    await user.selectOptions(screen.getByLabelText('회사 규모'), 'SME');
    await waitFor(() => expect(rowIds()).toEqual(['a', 'b']));
    expect(location()).toBe('/admin/interviews?tier=SME');
    await user.selectOptions(screen.getByLabelText('결과'), 'true');
    await waitFor(() => expect(rowIds()).toEqual(['a']));
    expect(queries.at(-1)).toBe('page=0&size=20&tier=SME&pass=true');

    // 지역 → 회사 목록이 그 지역 회사로 좁혀진다
    await user.selectOptions(await screen.findByLabelText('지역'), 'guro');
    await user.selectOptions(screen.getByLabelText('분야'), 'WEB_BACKEND');
    const companyOptions = within(screen.getByLabelText('회사')).getAllByRole('option').map((o) => o.getAttribute('value'));
    const expected = companiesIn('guro').filter((c) => c.domain === 'WEB_BACKEND').map((c) => c.id);
    expect(expected.length).toBeGreaterThan(1);
    expect(companyOptions.filter(Boolean)).toEqual(expected);
    await user.selectOptions(screen.getByLabelText('회사'), 'guro-web-backend-sme-1');
    await user.type(screen.getByLabelText('시작일'), '2026-12-01');
    await user.type(screen.getByLabelText('종료일'), '2026-12-04');
    await waitFor(() =>
      expect(queries.at(-1)).toBe(
        'page=0&size=20&tier=SME&pass=true&region=guro&domain=WEB_BACKEND&companyId=guro-web-backend-sme-1&from=2026-12-01&to=2026-12-04',
      ),
    );
    expect(location()).toContain('companyId=guro-web-backend-sme-1');

    // 다른 지역을 고르면 그 지역에 없는 회사 필터는 풀린다
    await user.selectOptions(screen.getByLabelText('지역'), 'pangyo');
    await waitFor(() => expect(location()).not.toContain('companyId='));

    // 필터 초기화
    await user.click(screen.getByRole('button', { name: '필터 초기화' }));
    await waitFor(() => expect(location()).toBe('/admin/interviews'));
    await waitFor(() => expect(queries.at(-1)).toBe('page=0&size=20'));
  });

  it('restoresFiltersFromQueryStringAndIgnoresInvalidValues', async () => {
    const queries = listBackend();
    renderAt('/admin/interviews?tier=SME&pass=false&from=2026-12-01&to=bad&domain=COBOL');
    await waitFor(() => expect(rowIds()).toEqual(['b']));
    expect(screen.getByLabelText('회사 규모')).toHaveValue('SME');
    expect(screen.getByLabelText('결과')).toHaveValue('false');
    expect(screen.getByLabelText('시작일')).toHaveValue('2026-12-01');
    expect(screen.getByLabelText('종료일')).toHaveValue('');
    expect(queries).toEqual(['page=0&size=20&tier=SME&pass=false&from=2026-12-01']);
  });

  it('paginatesWithPageQuery', async () => {
    const queries: string[] = [];
    server.use(
      api.adminInterviews((q) => {
        queries.push(q.toString());
        const p = Number(q.get('page'));
        return HttpResponse.json({ content: [summary({ id: `p${p}` })], page: p, size: 20, totalElements: 41, totalPages: 3 });
      }),
    );
    const { user } = renderAt('/admin/interviews');
    await waitFor(() => expect(rowIds()).toEqual(['p0']));
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이전' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(rowIds()).toEqual(['p1']));
    expect(location()).toBe('/admin/interviews?page=1');
    expect(queries.at(-1)).toBe('page=1&size=20');
  });

  it('rowClickOpensDetailReusingResultView', async () => {
    listBackend();
    server.use(api.detail(() => HttpResponse.json({ ...detail([{ id: 'q1', answer: '답변', score: 7 }], 'FINISHED'), id: 'c' })));
    const { user } = renderAt('/admin/interviews');
    await waitFor(() => expect(rowIds()).toHaveLength(4));

    await user.click(within(screen.getByTestId('history-row-c')).getByText('74'));
    expect(await screen.findByRole('heading', { name: '면접 상세' })).toBeInTheDocument();
    expect(location()).toBe('/admin/interviews/c');
    expect(await screen.findByLabelText('총점')).toBeInTheDocument();
    // 관리자 상세에는 게임 버튼이 없다
    expect(screen.queryByRole('button', { name: '같은 설정으로 다시 보기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '마을로 돌아가기' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: '← 면접 이력' }));
    await waitFor(() => expect(location()).toBe('/admin/interviews'));
  });

  it('emptyStates', async () => {
    listBackend([]);
    renderAt('/admin/interviews');
    expect(await screen.findByText('아직 면접 기록이 없습니다')).toBeInTheDocument();
  });

  it('filteredEmpty_showsNoMatchMessage', async () => {
    listBackend([summary({ id: 'a', companyTier: 'SME' })]);
    renderAt('/admin/interviews?tier=LARGE');
    expect(await screen.findByText('조건에 맞는 면접이 없습니다.')).toBeInTheDocument();
  });

  it('backendDown_showsBackendMessage', async () => {
    server.use(api.adminInterviews(() => new HttpResponse(null, { status: 502 })));
    renderAt('/admin/interviews');
    expect(await screen.findByRole('alert')).toHaveTextContent('백엔드 서버에 연결할 수 없습니다 (localhost:8080 실행 확인)');
  });
});
