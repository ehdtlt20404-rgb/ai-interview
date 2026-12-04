import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '../App';
import type { InterviewDetail } from '../api/types';
import { INTERVIEW_ID, THREE_QUESTIONS, api, detail, errorResponse } from '../test/fixtures';
import { server } from '../test/server';
import { MESSAGES } from '../api/errors';
import { ANSWER_WAITING_TEXT } from './InterviewChat';

const ANSWER = 'fetch join과 batch size로 쿼리 수를 줄였습니다';

function renderChat() {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[`/interview/${INTERVIEW_ID}`]}>
      <AppRoutes />
    </MemoryRouter>,
  );
  return { user };
}

/** 상세 응답을 호출 순서대로 돌려준다 (마지막 값은 계속 반복) */
function detailSequence(...details: InterviewDetail[]) {
  let call = 0;
  const handler = vi.fn(() => {
    const d = details[Math.min(call, details.length - 1)];
    call += 1;
    return HttpResponse.json(d);
  });
  server.use(api.detail(handler));
  return handler;
}

/** 답변 요청 본문을 모으고 응답은 respond가 정한다 */
function answerHandler(respond: (body: unknown, call: number) => Response | Promise<Response>) {
  const bodies: unknown[] = [];
  server.use(
    api.answer((body) => {
      bodies.push(body);
      return respond(body, bodies.length);
    }),
  );
  return bodies;
}

const noFollowUp = () => HttpResponse.json({ saved: true, followUp: null });
const answerBox = () => screen.getByLabelText('답변 입력');
const progress = () => screen.getByLabelText('진행 상황');
const chat = () => screen.getByRole('region', { name: '면접 대화' });

describe('InterviewChat', () => {
  it('firstQuestion_rendered_afterLoad', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    renderChat();

    expect(await screen.findByText('JPA N+1 문제를 설명해 주세요')).toBeInTheDocument();
    expect(screen.queryByText('트랜잭션 격리 수준을 설명해 주세요')).not.toBeInTheDocument();
    expect(progress()).toHaveTextContent('기본 질문 1 / 3');
    expect(within(chat()).getByText('기술')).toBeInTheDocument();
    expect(screen.getByLabelText('현재 질문 경과 시간')).toHaveTextContent('00:00');
  });

  it('answer_submit_showsFollowUpWhenReturned', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    let release: () => void = () => {};
    const bodies = answerHandler(
      () =>
        new Promise<Response>((resolve) => {
          release = () =>
            resolve(
              HttpResponse.json({
                saved: true,
                followUp: { id: 'q1-f', question: '쿼리 수는 어떻게 측정했나요?', intent: '근거 확인' },
              }),
            );
        }),
    );
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.type(answerBox(), ANSWER);
    await user.click(screen.getByRole('button', { name: '답변 제출' }));

    // 대기 연출 + 제출 중 입력 비활성
    expect(await screen.findByText(ANSWER_WAITING_TEXT)).toBeInTheDocument();
    expect(answerBox()).toBeDisabled();
    release();

    expect(await screen.findByText('쿼리 수는 어떻게 측정했나요?')).toBeInTheDocument();
    expect(within(chat()).getByText('꼬리질문')).toBeInTheDocument();
    expect(within(chat()).getByText(ANSWER)).toBeInTheDocument();
    expect(screen.queryByText(ANSWER_WAITING_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText('트랜잭션 격리 수준을 설명해 주세요')).not.toBeInTheDocument();
    expect(answerBox()).toHaveValue('');
    expect(bodies).toEqual([{ questionId: 'q1', answer: ANSWER }]);
  });

  it('answer_submit_movesToNextWhenNoFollowUp', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    const bodies = answerHandler(noFollowUp);
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.type(answerBox(), ANSWER);
    await user.click(screen.getByRole('button', { name: '답변 제출' }));

    expect(await screen.findByText('트랜잭션 격리 수준을 설명해 주세요')).toBeInTheDocument();
    expect(progress()).toHaveTextContent('기본 질문 2 / 3');
    expect(answerBox()).toHaveValue('');
    expect(within(chat()).queryByText('꼬리질문')).not.toBeInTheDocument();
    expect(bodies).toEqual([{ questionId: 'q1', answer: ANSWER }]);
  });

  it('followUp_notCountedInProgress', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    answerHandler((_, call) =>
      call === 1
        ? HttpResponse.json({ saved: true, followUp: { id: 'q1-f', question: '꼬리질문입니다', intent: '' } })
        : noFollowUp(),
    );
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '3');

    await user.type(answerBox(), ANSWER);
    await user.click(screen.getByRole('button', { name: '답변 제출' }));
    await screen.findByText('꼬리질문입니다');
    expect(progress()).toHaveTextContent('기본 질문 1 / 3');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '3');

    await user.type(answerBox(), '배포 전후 p95를 비교했습니다');
    await user.click(screen.getByRole('button', { name: '답변 제출' }));
    await screen.findByText('트랜잭션 격리 수준을 설명해 주세요');
    expect(progress()).toHaveTextContent('기본 질문 2 / 3');
  });

  it('ctrlEnter_submits', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    const bodies = answerHandler(noFollowUp);
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.type(answerBox(), '첫 줄{Enter}둘째 줄');
    expect(bodies).toHaveLength(0); // Enter만으로는 줄바꿈
    await user.keyboard('{Control>}{Enter}{/Control}');

    await screen.findByText('트랜잭션 격리 수준을 설명해 주세요');
    expect(bodies).toEqual([{ questionId: 'q1', answer: '첫 줄\n둘째 줄' }]);
  });

  it('dontKnow_submitsFixedText', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    const bodies = answerHandler(noFollowUp);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.click(screen.getByRole('button', { name: '모르겠습니다' }));
    expect(bodies).toHaveLength(0); // 확인 취소

    await user.click(screen.getByRole('button', { name: '모르겠습니다' }));
    await screen.findByText('트랜잭션 격리 수준을 설명해 주세요');

    expect(confirm).toHaveBeenCalledTimes(2);
    expect(bodies).toEqual([{ questionId: 'q1', answer: '모르겠습니다' }]);
  });

  it('llmError_showsRetry_andRetrySendsSameBody', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    const bodies = answerHandler((_, call) =>
      call === 1 ? errorResponse(502, 'LLM_API_ERROR', 'AI 서비스 호출에 실패했습니다') : noFollowUp(),
    );
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.type(answerBox(), ANSWER);
    await user.click(screen.getByRole('button', { name: '답변 제출' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGES.llm);
    expect(answerBox()).toHaveValue(ANSWER); // 입력 유지

    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    await screen.findByText('트랜잭션 격리 수준을 설명해 주세요');
    expect(bodies).toEqual([
      { questionId: 'q1', answer: ANSWER },
      { questionId: 'q1', answer: ANSWER },
    ]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(answerBox()).toHaveValue('');
  });

  it('rateLimited_showsToastWithoutRetry', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    answerHandler(() => errorResponse(503, 'LLM_RATE_LIMITED'));
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.type(answerBox(), ANSWER);
    await user.click(screen.getByRole('button', { name: '답변 제출' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('잠시 후 다시 시도');
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    expect(answerBox()).toHaveValue(ANSWER);
  });

  it('networkError_keepsInput_andShowsToast', async () => {
    detailSequence(detail(THREE_QUESTIONS));
    server.use(api.answer(() => HttpResponse.error()));
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.type(answerBox(), ANSWER);
    await user.click(screen.getByRole('button', { name: '답변 제출' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('서버에 연결할 수 없습니다. 입력한 내용은 그대로 있습니다');
    expect(answerBox()).toHaveValue(ANSWER);
    expect(answerBox()).toBeEnabled();
  });

  it('alreadyAnswered_resyncsFromDetail', async () => {
    // 다른 탭에서 q1을 이미 답변한 상태
    const detailCalls = detailSequence(
      detail(THREE_QUESTIONS),
      detail([{ ...THREE_QUESTIONS[0]!, answer: '다른 탭에서 한 답변' }, THREE_QUESTIONS[1]!, THREE_QUESTIONS[2]!]),
    );
    answerHandler(() => errorResponse(409, 'ALREADY_ANSWERED', '이미 답변한 질문입니다'));
    const { user } = renderChat();
    await screen.findByText('JPA N+1 문제를 설명해 주세요');

    await user.type(answerBox(), ANSWER);
    await user.click(screen.getByRole('button', { name: '답변 제출' }));

    expect(await screen.findByText('다른 탭에서 한 답변')).toBeInTheDocument();
    expect(screen.getByText('트랜잭션 격리 수준을 설명해 주세요')).toBeInTheDocument();
    expect(progress()).toHaveTextContent('기본 질문 2 / 3');
    expect(detailCalls).toHaveBeenCalledTimes(2);
  });

  it('reload_restoresHistoryAndResumesAtFirstUnanswered', async () => {
    detailSequence(
      detail([
        { ...THREE_QUESTIONS[0]!, answer: '첫 답변' },
        { id: 'q1-f', question: '꼬리질문 내용', follow: true, parentId: 'q1', answer: '꼬리 답변' },
        THREE_QUESTIONS[1]!,
        THREE_QUESTIONS[2]!,
      ]),
    );
    renderChat();

    expect(await screen.findByText('트랜잭션 격리 수준을 설명해 주세요')).toBeInTheDocument();
    expect(screen.getByText('JPA N+1 문제를 설명해 주세요')).toBeInTheDocument();
    expect(screen.getByText('첫 답변')).toBeInTheDocument();
    expect(screen.getByText('꼬리질문 내용')).toBeInTheDocument();
    expect(screen.getByText('꼬리 답변')).toBeInTheDocument();
    expect(screen.queryByText('갈등을 해결한 경험이 있나요?')).not.toBeInTheDocument();
    expect(progress()).toHaveTextContent('기본 질문 2 / 3');
    expect(answerBox()).toBeEnabled();
  });

  it('finished_redirectsToResult', async () => {
    detailSequence(detail(THREE_QUESTIONS.map((q) => ({ ...q, answer: '답변' })), 'FINISHED'));
    renderChat();

    expect(await screen.findByRole('heading', { name: '면접 결과' })).toBeInTheDocument();
    expect(await screen.findByLabelText('총점')).toHaveTextContent('78');
    expect(screen.getByText('합격 기준 70점')).toBeInTheDocument();
    expect(screen.queryByLabelText('답변 입력')).not.toBeInTheDocument();
  });

  it('allAnswered_finishButton_postsAndNavigatesToResult', async () => {
    const answered = THREE_QUESTIONS.map((q) => ({ ...q, answer: '답변' }));
    detailSequence(detail(answered), detail(answered, 'FINISHED'));
    const finish = vi.fn(() => HttpResponse.json({}));
    server.use(api.finish(finish));
    const { user } = renderChat();

    await user.click(await screen.findByRole('button', { name: '면접 종료' }));

    expect(await screen.findByRole('heading', { name: '면접 결과' })).toBeInTheDocument();
    // 결과 화면의 상세 조회까지 끝낸 뒤 종료 (요청이 다음 테스트로 넘어가지 않게)
    expect(await screen.findByLabelText('총점')).toHaveTextContent('78');
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('finishIncomplete_resyncsAndScrollsToUnanswered', async () => {
    const answered = THREE_QUESTIONS.map((q) => ({ ...q, answer: '답변' }));
    detailSequence(
      detail(answered),
      detail([...answered.slice(0, 2), THREE_QUESTIONS[2]!]), // 서버 기준 q3 미답변
    );
    server.use(api.finish(() => errorResponse(409, 'INTERVIEW_INCOMPLETE')));
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { user } = renderChat();

    await user.click(await screen.findByRole('button', { name: '면접 종료' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('답변하지 않은 질문이 있습니다');
    await waitFor(() => expect(answerBox()).toBeEnabled());
    expect(scroll.mock.contexts.some((el) => (el as HTMLElement).id === 'question-q3')).toBe(true);
  });
});
