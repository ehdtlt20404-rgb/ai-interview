import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '../App';
import type { InterviewDetail } from '../api/types';
import { POLL_SETTINGS } from '../hooks/useInterviewPolling';
import { SETUP_STORAGE_KEY } from '../settings/setup';
import { INTERVIEW_ID, api, detail, errorResponse } from '../test/fixtures';
import { server } from '../test/server';

/** 평가 완료된 면접: q1(L2, 꼬리질문 q1-f 포함), q2(L4), q3(L0) */
function finished(): InterviewDetail {
  const d = detail(
    [
      {
        id: 'q1',
        question: 'JPA N+1 문제를 설명해 주세요',
        answer: '연관 엔티티를 지연 로딩할 때 쿼리가 많이 나갑니다',
        answerLevel: 'L2',
        answerGap: '해결 방법(fetch join, batch size)의 차이를 설명하지 못함',
        score: 5,
        feedback: '현상은 맞게 설명했습니다',
        better: 'fetch join은 한 번에 조인해서 가져오고, batch size는 IN 절로 묶어 가져옵니다',
      },
      {
        id: 'q1-f',
        question: '페이징과 fetch join을 같이 쓰면 어떻게 되나요?',
        follow: true,
        parentId: 'q1',
        answer: '메모리에서 페이징합니다',
        answerLevel: null,
        score: 6,
        better: '컬렉션 fetch join + 페이징은 경고와 함께 메모리 페이징이 됩니다',
      },
      {
        id: 'q2',
        question: '트랜잭션 격리 수준을 설명해 주세요',
        answer: '실무에서 READ COMMITTED를 썼고 재고만 비관적 락을 걸었습니다',
        answerLevel: 'L4',
        score: 9,
        better: '모범답안2',
      },
      {
        id: 'q3',
        question: '갈등을 해결한 경험이 있나요?',
        category: '경험',
        answer: '모르겠습니다',
        answerLevel: 'L0',
        answerGap: '서버 필터: EVASIVE',
        score: 1,
        better: '모범답안3',
      },
    ],
    'FINISHED',
  );
  return {
    ...d,
    context: { ...d.context, companyName: '테스트회사', companyTier: 'LARGE', career: 'Y3_5', skills: ['Java', 'Kafka'] },
    result: { total: 62, pass: false, summary: '기본기는 있으나 근거가 부족합니다', strengths: ['명확한 표현'], weaknesses: ['근거 부족'] },
  };
}

function LocationDisplay() {
  return <p data-testid="location">{useLocation().pathname}</p>;
}

function renderAt(path: string) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <Routes>
        <Route path="*" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>,
  );
  return { user, ...view };
}

const resultPath = `/interviews/${INTERVIEW_ID}/result`;
const card = (id: string) => screen.getByTestId(`question-card-${id}`);

describe('ResultPage / InterviewResultView', () => {
  const original = { ...POLL_SETTINGS };

  beforeEach(() => {
    POLL_SETTINGS.intervalMs = 20;
  });

  afterEach(() => {
    Object.assign(POLL_SETTINGS, original);
  });

  it('pollingSettings_productionValues', () => {
    expect(original).toEqual({ intervalMs: 3000, maxAttempts: 20 });
  });

  it('rendersQuestionCardsWithLevelBadgeAndGap', async () => {
    server.use(api.detail(() => HttpResponse.json(finished())));
    renderAt(resultPath);

    expect(await screen.findByLabelText('총점')).toHaveTextContent('62');
    expect(screen.getByText('불합격')).toBeInTheDocument();
    expect(screen.getByText('합격 기준 70점')).toBeInTheDocument();
    expect(screen.getByText('테스트회사')).toBeInTheDocument();
    expect(screen.getByText('대기업·IT대기업')).toBeInTheDocument();
    expect(screen.getByText('3~5년차')).toBeInTheDocument();
    expect(screen.getByText('Kafka')).toBeInTheDocument();
    expect(screen.getByText('기본기는 있으나 근거가 부족합니다')).toBeInTheDocument();

    // 질문 순서대로
    const cards = screen.getAllByTestId(/^question-card-/).map((el) => el.dataset.testid);
    expect(cards).toEqual(['question-card-q1', 'question-card-q1-f', 'question-card-q2', 'question-card-q3']);

    const q1 = within(card('q1'));
    expect(q1.getByText('Q1')).toBeInTheDocument();
    expect(q1.getByText('JPA N+1 문제를 설명해 주세요')).toBeInTheDocument();
    expect(q1.getByText('연관 엔티티를 지연 로딩할 때 쿼리가 많이 나갑니다')).toBeInTheDocument();
    expect(q1.getByLabelText('점수')).toHaveTextContent('5');
    expect(q1.getByText('해결 방법(fetch join, batch size)의 차이를 설명하지 못함')).toBeInTheDocument();
    expect(q1.getByText('현상은 맞게 설명했습니다')).toBeInTheDocument();

    // 등급 배지: 색 구분 + 툴팁(title)에 한 줄 정의
    const l2 = q1.getByText('L2');
    expect(l2.className).toMatch(/orange/);
    expect(l2).toHaveAttribute('title', expect.stringContaining('대략 설명'));
    expect(within(card('q2')).getByText('L4').className).toMatch(/green/);
    expect(within(card('q3')).getByText('L0').className).toMatch(/red/);
    expect(within(card('q3')).getByText('L0')).toHaveAttribute('title', expect.stringContaining('회피'));
    expect(within(card('q1-f')).getByText('미분류')).toBeInTheDocument();
  });

  it('showsFollowUpUnderParentQuestion', async () => {
    server.use(api.detail(() => HttpResponse.json(finished())));
    renderAt(resultPath);

    const followCard = await screen.findByTestId('question-card-q1-f');
    // 부모(q1) 그룹 안의 꼬리질문 영역에 들어간다
    const group = card('q1').parentElement!;
    expect(group.contains(followCard)).toBe(true);
    expect(followCard.parentElement).not.toBe(group);
    expect(followCard.parentElement!.className).toMatch(/followUps/);
    expect(within(followCard).getByText('꼬리질문')).toBeInTheDocument();
    expect(within(followCard).getByText('Q1-꼬리')).toBeInTheDocument();
    expect(card('q2').parentElement!.contains(followCard)).toBe(false);
    // 꼬리질문은 기본 질문 번호에 안 들어간다
    expect(within(card('q2')).getByText('Q2')).toBeInTheDocument();
  });

  it('togglesBetterAnswer', async () => {
    server.use(api.detail(() => HttpResponse.json(finished())));
    const { user } = renderAt(resultPath);
    const q1 = within(await screen.findByTestId('question-card-q1'));
    const better = 'fetch join은 한 번에 조인해서 가져오고, batch size는 IN 절로 묶어 가져옵니다';

    expect(q1.queryByText(better)).not.toBeInTheDocument();
    const toggle = q1.getByRole('button', { name: '모범답안 보기' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(q1.getByText(better)).toBeInTheDocument();
    expect(q1.getByRole('button', { name: '모범답안 접기' })).toHaveAttribute('aria-expanded', 'true');
    // 다른 문항은 그대로 접힘
    expect(within(card('q2')).queryByText('모범답안2')).not.toBeInTheDocument();

    await user.click(q1.getByRole('button', { name: '모범답안 접기' }));
    expect(q1.queryByText(better)).not.toBeInTheDocument();
  });

  it('pollsWhileEvaluatingAndStopsWhenFinished', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const evaluating = { ...finished(), status: 'EVALUATING' as const, result: null };
    const responses = [evaluating, evaluating, finished()];
    const handler = vi.fn(() => HttpResponse.json(responses[Math.min(handler.mock.calls.length - 1, 2)]));
    server.use(api.detail(handler));
    renderAt(resultPath);

    expect(await screen.findByText('면접 위원회가 평가 중입니다')).toBeInTheDocument();
    expect(await screen.findByLabelText('총점')).toHaveTextContent('62');
    expect(screen.queryByText('면접 위원회가 평가 중입니다')).not.toBeInTheDocument();

    // FINISHED 이후 더 조회하지 않음
    await new Promise((r) => setTimeout(r, POLL_SETTINGS.intervalMs * 5));
    expect(handler).toHaveBeenCalledTimes(3);
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      `[POLL] id=${INTERVIEW_ID} attempt=1 status=EVALUATING`,
      `[POLL] id=${INTERVIEW_ID} attempt=2 status=FINISHED`,
    ]);
  });

  it('pollingStopsAfterMaxAttempts', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    POLL_SETTINGS.maxAttempts = 3;
    const handler = vi.fn(() => HttpResponse.json({ ...finished(), status: 'EVALUATING', result: null }));
    server.use(api.detail(handler));
    renderAt(resultPath);

    expect(await screen.findByText(/평가가 예상보다 오래 걸리고 있습니다/)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, POLL_SETTINGS.intervalMs * 5));
    expect(handler).toHaveBeenCalledTimes(1 + 3);
    expect(screen.getByRole('button', { name: '다시 확인' })).toBeInTheDocument();
  });

  it('pollingTimerClearedOnUnmount', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const handler = vi.fn(() => HttpResponse.json({ ...finished(), status: 'EVALUATING', result: null }));
    server.use(api.detail(handler));
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { unmount } = renderAt(resultPath);
    await screen.findByText('면접 위원회가 평가 중입니다');

    unmount();
    const handled = handler.mock.calls.length;
    const attempted = fetchSpy.mock.calls.length;
    await new Promise((r) => setTimeout(r, POLL_SETTINGS.intervalMs * 5));
    // 타이머가 정리돼서 요청 시도 자체가 없어야 한다 (abort만으로 막는 게 아니라)
    expect(fetchSpy).toHaveBeenCalledTimes(attempted);
    expect(handler).toHaveBeenCalledTimes(handled);
  });

  it('showsFailedMessageWhenStatusFailed', async () => {
    const handler = vi.fn(() => HttpResponse.json({ ...finished(), status: 'FAILED', result: null }));
    server.use(api.detail(handler));
    renderAt(resultPath);

    expect(await screen.findByRole('alert')).toHaveTextContent('평가 중 오류가 발생했습니다');
    expect(screen.getByRole('link', { name: '면접 화면으로 가서 다시 평가' })).toHaveAttribute(
      'href',
      `/interview/${INTERVIEW_ID}`,
    );
    expect(screen.queryByLabelText('총점')).not.toBeInTheDocument();
    await new Promise((r) => setTimeout(r, POLL_SETTINGS.intervalMs * 3));
    expect(handler).toHaveBeenCalledTimes(1); // FAILED는 폴링하지 않음
  });

  it('notFound_showsMessage', async () => {
    server.use(api.detail(() => errorResponse(404, 'INTERVIEW_NOT_FOUND', '원문')));
    renderAt(resultPath);

    expect(await screen.findByRole('alert')).toHaveTextContent('면접을 찾을 수 없습니다');
  });

  it('historyDetail_reusesResultView', async () => {
    server.use(api.detail(() => HttpResponse.json(finished())));
    renderAt(`/history/${INTERVIEW_ID}`);

    expect(await screen.findByRole('heading', { name: '면접 이력 상세' })).toBeInTheDocument();
    expect(await screen.findByLabelText('총점')).toHaveTextContent('62');
    expect(screen.getByTestId('question-card-q1-f')).toBeInTheDocument();
  });

  it('retryWithSameSettings_fillsSetupAndNavigatesHome', async () => {
    server.use(api.detail(() => HttpResponse.json(finished())));
    window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({ resume: '지난 이력' }));
    const { user } = renderAt(resultPath);

    await user.click(await screen.findByRole('button', { name: '같은 설정으로 다시 보기' }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/));
    expect(screen.getByRole('radio', { name: /대기업/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Kafka 삭제' })).toBeInTheDocument();
    expect(screen.getByLabelText(/회사명/)).toHaveValue('테스트회사');
    expect(screen.getByLabelText(/이력 요약/)).toHaveValue('지난 이력');
  });

  it('historyLink_navigatesToHistory', async () => {
    server.use(
      api.detail(() => HttpResponse.json(finished())),
      api.list(() => HttpResponse.json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 })),
    );
    const { user } = renderAt(resultPath);

    await user.click(await screen.findByRole('link', { name: '이력으로' }));
    expect(await screen.findByRole('heading', { name: '면접 이력' })).toBeInTheDocument();
  });

  it('mapsLegacyServerFilterGap', async () => {
    const d = finished();
    const legacy = (id: string, answerGap: string) => ({ ...d.questions.find((q) => q.id === id)!, answerGap });
    server.use(
      api.detail(() =>
        HttpResponse.json({
          ...d,
          questions: [
            legacy('q1', '서버 필터: TOO_SHORT'),
            legacy('q2', '서버 필터: SOMETHING_NEW'),
            legacy('q3', '서버 필터: EVASIVE'),
          ],
        }),
      ),
    );
    renderAt(resultPath);

    const q1 = within(await screen.findByTestId('question-card-q1'));
    expect(q1.getByText('답변이 너무 짧아 평가할 내용이 없습니다')).toBeInTheDocument();
    expect(within(card('q2')).getByText('답변을 평가할 수 없습니다')).toBeInTheDocument();
    expect(within(card('q3')).getByText('구체적인 답변 없이 모른다고 답해 평가할 내용이 없습니다')).toBeInTheDocument();
    expect(screen.queryByText(/서버 필터/)).not.toBeInTheDocument();
    expect(screen.queryByText(/TOO_SHORT|EVASIVE|SOMETHING_NEW/)).not.toBeInTheDocument();
  });

  it('hidesCompanyWhenNameEmpty', async () => {
    const d = finished();
    server.use(api.detail(() => HttpResponse.json({ ...d, context: { ...d.context, companyName: null } })));
    renderAt(resultPath);

    await screen.findByLabelText('총점');
    expect(screen.queryByText('회사')).not.toBeInTheDocument();
    // 규모는 한 번만 표시 (회사 칸에 티어명이 중복되지 않음)
    expect(screen.getByText('규모')).toBeInTheDocument();
    expect(screen.getAllByText('대기업·IT대기업')).toHaveLength(1);
  });

  it('showsCompanyWhenNamePresent', async () => {
    server.use(api.detail(() => HttpResponse.json(finished())));
    renderAt(resultPath);

    expect(await screen.findByText('회사')).toBeInTheDocument();
    expect(screen.getByText('테스트회사')).toBeInTheDocument();
  });

  it('resultPageLinksBackToTownWithFrom', async () => {
    server.use(api.detail(() => HttpResponse.json(finished())));
    renderAt(resultPath);

    const link = await screen.findByRole('link', { name: '마을로 돌아가기' });
    expect(link).toHaveAttribute('href', '/town?from=LARGE');
  });
});
