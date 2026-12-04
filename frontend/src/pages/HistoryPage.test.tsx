import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppRoutes } from '../App';
import type { InterviewSummary } from '../api/types';
import { api, detail, page, summary } from '../test/fixtures';
import { server } from '../test/server';

const ALL: InterviewSummary[] = [
  summary({ id: 'a', companyTier: 'SME', companyName: '알파', total: 82, pass: true, createdAt: '2026-12-04T15:20:00.1' }),
  summary({ id: 'b', companyTier: 'SME', companyName: null, total: 55, pass: false }),
  summary({ id: 'c', companyTier: 'LARGE', companyName: '베타', career: 'Y3_5', total: 74, pass: true }),
  summary({ id: 'd', companyTier: 'MID', status: 'IN_PROGRESS', total: null, pass: null }),
];

/** 백엔드처럼 tier·pass로 거른 목록을 돌려주고, 받은 쿼리를 기록한다 */
function listBackend(rows: InterviewSummary[] = ALL) {
  const queries: string[] = [];
  server.use(
    api.list((q) => {
      queries.push(q.toString());
      const tier = q.get('tier');
      const pass = q.get('pass');
      return HttpResponse.json(
        page(rows.filter((r) => (!tier || r.companyTier === tier) && (!pass || String(r.pass) === pass))),
      );
    }),
  );
  return queries;
}

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

function renderHistory(path = '/history') {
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

const rowIds = () => screen.queryAllByTestId(/^history-row-/).map((el) => el.dataset.testid?.replace('history-row-', ''));
const location = () => screen.getByTestId('location').textContent;

describe('HistoryPage', () => {
  it('rendersRowsWithCompanyFallbackAndStatus', async () => {
    listBackend();
    renderHistory();

    await waitFor(() => expect(rowIds()).toEqual(['a', 'b', 'c', 'd']));
    const a = within(screen.getByTestId('history-row-a'));
    expect(a.getByText('2026-12-04 15:20')).toBeInTheDocument();
    expect(a.getByText('알파')).toBeInTheDocument();
    expect(a.getByText('82')).toBeInTheDocument();
    expect(a.getByText('합격')).toBeInTheDocument();
    expect(a.getByText('완료')).toBeInTheDocument();
    // 회사명 없으면 티어명
    expect(within(screen.getByTestId('history-row-b')).getAllByText('중소기업')).toHaveLength(2);
    expect(within(screen.getByTestId('history-row-b')).getByText('불합격')).toBeInTheDocument();
    const d = within(screen.getByTestId('history-row-d'));
    expect(d.getByText('진행 중')).toBeInTheDocument();
    expect(d.getAllByText('-')).toHaveLength(2);
  });

  it('filtersHistoryByTierAndPassAndSyncsQueryString', async () => {
    const queries = listBackend();
    const { user } = renderHistory();
    await waitFor(() => expect(rowIds()).toHaveLength(4));

    await user.selectOptions(screen.getByLabelText('회사 규모'), 'SME');
    await waitFor(() => expect(rowIds()).toEqual(['a', 'b']));
    expect(location()).toBe('/history?tier=SME');

    await user.selectOptions(screen.getByLabelText('결과'), 'true');
    await waitFor(() => expect(rowIds()).toEqual(['a']));
    expect(location()).toBe('/history?tier=SME&pass=true');
    expect(queries.at(-1)).toBe('page=0&size=20&tier=SME&pass=true');

    // 전체로 되돌리면 쿼리에서 빠진다
    await user.selectOptions(screen.getByLabelText('회사 규모'), '');
    await waitFor(() => expect(rowIds()).toEqual(['a', 'c']));
    expect(location()).toBe('/history?pass=true');
    expect(queries.at(-1)).toBe('page=0&size=20&pass=true');
  });

  it('restoresFiltersFromQueryString', async () => {
    const queries = listBackend();
    renderHistory('/history?tier=SME&pass=false');

    await waitFor(() => expect(rowIds()).toEqual(['b']));
    expect(screen.getByLabelText('회사 규모')).toHaveValue('SME');
    expect(screen.getByLabelText('결과')).toHaveValue('false');
    expect(queries).toEqual(['page=0&size=20&tier=SME&pass=false']);
  });

  it('invalidQueryValues_ignored', async () => {
    const queries = listBackend();
    renderHistory('/history?tier=HUGE&pass=maybe');

    await waitFor(() => expect(rowIds()).toHaveLength(4));
    expect(screen.getByLabelText('회사 규모')).toHaveValue('');
    expect(queries).toEqual(['page=0&size=20']);
  });

  it('rowClick_navigatesToHistoryDetail', async () => {
    listBackend();
    server.use(api.detail(() => HttpResponse.json({ ...detail([{ id: 'q1', answer: '답변' }], 'FINISHED'), id: 'c' })));
    const { user } = renderHistory();
    await waitFor(() => expect(rowIds()).toHaveLength(4));

    await user.click(within(screen.getByTestId('history-row-c')).getByText('74'));

    expect(await screen.findByRole('heading', { name: '면접 이력 상세' })).toBeInTheDocument();
    expect(location()).toBe('/history/c');
  });

  it('showsEmptyHistoryState', async () => {
    listBackend([]);
    const { user } = renderHistory();

    expect(await screen.findByText('아직 면접 기록이 없습니다')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: '새 면접' }));
    await waitFor(() => expect(location()).toBe('/'));
  });

  it('filteredEmpty_showsNoMatchMessage', async () => {
    listBackend([summary({ id: 'a', companyTier: 'SME' })]);
    renderHistory('/history?tier=LARGE');

    expect(await screen.findByText('조건에 맞는 면접이 없습니다.')).toBeInTheDocument();
    expect(screen.queryByText('아직 면접 기록이 없습니다')).not.toBeInTheDocument();
  });

  it('backendDown_showsBackendMessage', async () => {
    server.use(api.list(() => new HttpResponse(null, { status: 502 })));
    renderHistory();

    expect(await screen.findByRole('alert')).toHaveTextContent('백엔드 서버에 연결할 수 없습니다 (localhost:8080 실행 확인)');
  });
});
