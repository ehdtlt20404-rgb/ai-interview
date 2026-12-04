import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AnswerLevel, CompanyTier, InterviewDetail } from '../api/types';
import { AppRoutes } from '../App';
import { EventBus } from '../game/EventBus';
import { INTERVIEWER_PANELS } from '../game/character/interviewerPanels';
import { assignAll } from '../game/room/assignInterviewer';
import { roomBus, type RoomEventMap, type RoomEventName } from '../game/room/roomEvents';
import { APOLOGY_TEXT, FAREWELL_TEXT, ROOM_TIMINGS } from '../game/room/roomScript';
import { POLL_SETTINGS } from '../hooks/useInterviewPolling';
import { INTERVIEW_ID, THREE_QUESTIONS, api, detail, errorResponse } from '../test/fixtures';
import { mockGames } from '../test/phaserMock';
import { companyHandlers } from '../test/companies';
import { SAMPLE_PROFILE, storeProfile } from '../test/profile';
import { server } from '../test/server';

vi.mock('phaser', async () => (await import('../test/phaserMock')).phaserModule);

type Recorded = { [K in RoomEventName]: { event: K; payload: RoomEventMap[K] } }[RoomEventName];

const RECORDED_EVENTS: RoomEventName[] = ['room:say', 'room:think', 'room:react', 'room:player-say', 'room:skip-typing'];
let events: Recorded[] = [];
const recorders: Array<() => void> = [];

function startRecording() {
  events = [];
  for (const name of RECORDED_EVENTS) {
    const listener = (payload: unknown) => events.push({ event: name, payload } as Recorded);
    EventBus.on(name, listener);
    recorders.push(() => EventBus.off(name, listener));
  }
}

const says = () => events.flatMap((e) => (e.event === 'room:say' ? [e.payload] : []));
const reacts = () => events.flatMap((e) => (e.event === 'room:react' ? [e.payload] : []));
const lastSay = () => says().at(-1);

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

function renderApp(path: string) {
  mockGames.length = 0;
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <LocationDisplay />
    </MemoryRouter>,
  );
  return { user };
}

const location = () => screen.getByTestId('location').textContent;
const answerBox = () => screen.getByRole('textbox', { name: '답변' });

/** 씬 대신 타이핑 완료 알림 */
function typingDone(speakerId: string) {
  act(() => roomBus.emit('room:typing-done', { speakerId }));
}

/** 이 질문 말풍선이 나올 때까지 기다린 뒤 화자 id */
async function waitForQuestion(text: string): Promise<string> {
  await waitFor(() => expect(says().some((s) => s.text === text)).toBe(true));
  return says().filter((s) => s.text === text).at(-1)!.speakerId;
}

function withTier(d: InterviewDetail, tier: CompanyTier): InterviewDetail {
  return { ...d, context: { ...d.context, companyTier: tier } };
}

const Q1 = THREE_QUESTIONS[0]!.question!;
const Q2 = THREE_QUESTIONS[1]!.question!;
const Q3 = THREE_QUESTIONS[2]!.question!;

describe('RoomPage', () => {
  const saved = { ...ROOM_TIMINGS };
  const savedPoll = { ...POLL_SETTINGS };

  beforeEach(() => {
    Object.assign(ROOM_TIMINGS, { enterTimeoutMs: 0, greetPauseMs: 0, reactMs: 0, evaluatingMemoMs: 60_000 });
    POLL_SETTINGS.intervalMs = 10;
    // 면접실은 예전처럼 /town?from= 으로 돌아가고, /town이 마지막 지역 마을로 보낸다
    storeProfile({ ...SAMPLE_PROFILE, lastRegionId: 'pangyo' });
    server.use(...companyHandlers);
    startRecording();
  });

  afterEach(() => {
    Object.assign(ROOM_TIMINGS, saved);
    Object.assign(POLL_SETTINGS, savedPoll);
    recorders.splice(0).forEach((off) => off());
  });

  it('startsInterviewAndReplacesUrlWithId', async () => {
    let body: unknown;
    server.use(
      api.create((b) => {
        body = b;
        return HttpResponse.json({ interviewId: INTERVIEW_ID, questions: [] });
      }),
      api.detail(() => HttpResponse.json(detail(THREE_QUESTIONS))),
    );
    renderApp('/room/new?tier=SME');

    // 인사 → (타이핑 끝) → 서류 검토 → 생성
    await waitFor(() => expect(lastSay()).toEqual({ speakerId: 'sme-1', text: '안녕하세요, 동이님. 앉으세요.', tag: null }));
    expect(body).toBeUndefined();
    expect(answerBox()).toBeDisabled();
    typingDone('sme-1');

    await waitFor(() => expect(location()).toBe(`/room/${INTERVIEW_ID}`));
    expect(events).toContainEqual({ event: 'room:think', payload: { speakerId: 'sme-1', label: '서류 검토 중' } });
    const a = SAMPLE_PROFILE.applicant;
    expect(body).toEqual({
      role: a.role,
      jobFamily: 'IT',
      companyTier: 'SME',
      career: a.career,
      type: 'MIX',
      level: a.level,
      count: a.count,
      skills: a.skills,
      companyName: null,
      includeAiQuestion: a.includeAiQuestion,
      resume: a.resume,
    });
    // URL이 바뀌어도 장면(게임)은 하나로 이어진다
    expect(await waitForQuestion(Q1)).toBe('sme-2');
    expect(mockGames).toHaveLength(1);
    expect(mockGames[0]!.destroy).not.toHaveBeenCalled();
  });

  it('startsWithCompanyIdFromTownCardAndReturnsToThatBuilding', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      api.create((b) => {
        body = b as Record<string, unknown>;
        return HttpResponse.json({ interviewId: INTERVIEW_ID, questions: [] });
      }),
      api.detail(() => HttpResponse.json(detail(THREE_QUESTIONS))),
    );
    const { user } = renderApp('/room/new?tier=SME&company=web-backend-sme');
    await waitFor(() => expect(lastSay()?.speakerId).toBe('sme-1'));
    typingDone('sme-1');
    await waitFor(() => expect(location()).toBe(`/room/${INTERVIEW_ID}`));
    expect(body).toMatchObject({ companyTier: 'SME', companyId: 'web-backend-sme' });
    await waitForQuestion(Q1);

    // 나가면 그 회사 건물 앞으로
    await user.click(screen.getByRole('button', { name: '나가기' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '나가기' }));
    await waitFor(() => expect(location()).toBe('/town?from=web-backend-sme'));
  });

  it('emitsSayWithAssignedSpeaker', async () => {
    // 대기업: 기술 질문은 실무(TECH), 꼬리질문은 부모 질문과 같은 사람
    const questions = [
      { id: 'q1', question: Q1, category: '기술', answer: '답변' },
      { id: 'q1-f', question: '그럼 fetch join의 한계는요?', category: '기술', follow: true, parentId: 'q1' },
      { id: 'q2', question: Q3, category: '경험' },
    ];
    server.use(api.detail(() => HttpResponse.json(withTier(detail(questions), 'LARGE'))));
    renderApp(`/room/${INTERVIEW_ID}`);

    const panel = INTERVIEWER_PANELS.LARGE;
    const expected = assignAll(
      questions.map((q) => ({ id: q.id, category: q.category, follow: q.follow ?? false, parentId: q.parentId ?? null })),
      panel,
    );
    const speaker = await waitForQuestion('그럼 fetch join의 한계는요?');
    expect(speaker).toBe(expected.get('q1')!.speakerId);
    expect(panel.find((m) => m.id === speaker)!.role).toBe('TECH');
    expect(lastSay()!.tag).toBe('꼬리질문');
  });

  it('inputDisabledUntilTypingDone', async () => {
    server.use(api.detail(() => HttpResponse.json(detail(THREE_QUESTIONS))));
    const { user } = renderApp(`/room/${INTERVIEW_ID}`);

    const speaker = await waitForQuestion(Q1);
    expect(lastSay()!.tag).toBe('기술');
    expect(answerBox()).toBeDisabled();
    expect(screen.getByRole('button', { name: '모르겠습니다' })).toBeDisabled();

    // 타이핑 중 Enter → 즉시 완성 요청
    await user.keyboard('{Enter}');
    expect(events.some((e) => e.event === 'room:skip-typing')).toBe(true);

    // 다른 화자의 완료 알림은 무시
    typingDone('sme-1');
    expect(answerBox()).toBeDisabled();

    typingDone(speaker);
    await waitFor(() => expect(answerBox()).toBeEnabled());
    expect(answerBox()).toHaveFocus();
    expect(screen.getByRole('button', { name: '답변 제출' })).toBeDisabled(); // 빈 입력
    await user.type(answerBox(), '답');
    expect(screen.getByRole('button', { name: '답변 제출' })).toBeEnabled();
  });

  it('emitsNodOnHighLevelAndTiltOnLowLevel', async () => {
    const levels: Record<string, AnswerLevel> = {};
    const answers: Record<string, string> = {};
    server.use(
      api.detail(() =>
        HttpResponse.json(
          detail(
            THREE_QUESTIONS.map((q) => ({ ...q, answer: answers[q.id] ?? null, answerLevel: levels[q.id] ?? null })),
          ),
        ),
      ),
      api.answer((b) => {
        const { questionId, answer } = b as { questionId: string; answer: string };
        answers[questionId] = answer;
        levels[questionId] = questionId === 'q1' ? 'L4' : questionId === 'q2' ? 'L0' : 'L2';
        return HttpResponse.json({ saved: true, followUp: null });
      }),
    );
    const { user } = renderApp(`/room/${INTERVIEW_ID}`);

    // q1: 좋은 답변 → 끄덕임
    const s1 = await waitForQuestion(Q1);
    typingDone(s1);
    await waitFor(() => expect(answerBox()).toBeEnabled());
    await user.type(answerBox(), 'N+1은 연관 엔티티를 지연 로딩하면서 쿼리가 N번 더 나가는 문제입니다{Enter}');
    await waitFor(() => expect(reacts()).toContainEqual({ speakerId: s1, kind: 'nod' }));
    expect(events).toContainEqual({
      event: 'room:player-say',
      payload: { text: 'N+1은 연관 엔티티를 지연 로딩하면서 쿼리가 N번 더 나가는 문제입니다' },
    });
    expect(events).toContainEqual({ event: 'room:think', payload: { speakerId: s1, label: '음…' } });

    // q2: 모르겠습니다 → 갸웃
    const s2 = await waitForQuestion(Q2);
    typingDone(s2);
    await waitFor(() => expect(answerBox()).toBeEnabled());
    await user.click(screen.getByRole('button', { name: '모르겠습니다' }));
    await waitFor(() => expect(reacts()).toContainEqual({ speakerId: s2, kind: 'tilt' }));

    // q3: L2 → 반응 없음(idle)
    const s3 = await waitForQuestion(Q3);
    typingDone(s3);
    await waitFor(() => expect(answerBox()).toBeEnabled());
    await user.type(answerBox(), '팀원과 대화로 풀었습니다{Enter}');
    await waitFor(() => expect(reacts()).toContainEqual({ speakerId: s3, kind: 'idle' }));
    // 마지막 답변 뒤 종료 안내
    await waitFor(() => expect(lastSay()).toEqual({ speakerId: 'sme-1', text: FAREWELL_TEXT, tag: null }));
  });

  it('restoresInProgressInterviewOnReload', async () => {
    const questions = [
      { ...THREE_QUESTIONS[0]!, answer: '첫 답변' },
      { ...THREE_QUESTIONS[1]!, answer: '둘째 답변' },
      THREE_QUESTIONS[2]!,
    ];
    server.use(api.detail(() => HttpResponse.json(detail(questions))));
    const { user } = renderApp(`/room/${INTERVIEW_ID}`);

    // 인사·생성 없이 남은 질문부터. 경험 질문 → 팀장(김팀장)
    expect(await waitForQuestion(Q3)).toBe('sme-1');
    expect(says().map((s) => s.text)).toEqual([Q3]);
    expect(screen.getByTestId('room-progress')).toHaveTextContent('기본 질문 3 / 3');

    // 대화기록: 화자 이름과 함께 텍스트로
    await user.click(screen.getByRole('button', { name: '대화기록' }));
    const history = screen.getByRole('complementary', { name: '대화기록' });
    expect(within(history).getByText('첫 답변')).toBeInTheDocument();
    expect(within(history).getAllByText(/오대리 · 실무/)).toHaveLength(2);
    expect(within(history).getByText(/김팀장 · 팀장/)).toBeInTheDocument();
  });

  it('exitConfirmReturnsToTownWithFrom', async () => {
    server.use(api.detail(() => HttpResponse.json(detail(THREE_QUESTIONS))));
    const { user } = renderApp(`/room/${INTERVIEW_ID}`);
    await waitForQuestion(Q1);
    const game = mockGames[0]!;

    await user.click(screen.getByRole('button', { name: '나가기' }));
    const dialog = screen.getByRole('dialog', { name: '면접실을 나갈까요?' });
    await user.click(within(dialog).getByRole('button', { name: '계속하기' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(location()).toBe(`/room/${INTERVIEW_ID}`);

    await user.click(screen.getByRole('button', { name: '나가기' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '나가기' }));

    await waitFor(() => expect(location()).toBe('/town/pangyo?from=SME'));
    expect(game.destroy).toHaveBeenCalledWith(true);
    // 면접실 리스너는 전부 해제 (마을 게임만 남음)
    for (const name of ['room:ready', 'room:typing-done', 'room:open-history'] as const) {
      expect(EventBus.listenerCount(name)).toBe(0);
    }
    const town = await screen.findByTestId('town-game');
    expect(mockGames.filter((g) => g.config.parent === town)).toHaveLength(1);
    expect(mockGames.filter((g) => g.destroy.mock.calls.length === 0)).toHaveLength(1);
  });

  it('showsToastAndApologyBubbleOnLlmError', async () => {
    server.use(
      api.detail(() => HttpResponse.json(detail(THREE_QUESTIONS))),
      api.answer(() => errorResponse(502, 'LLM_API_ERROR')),
    );
    const { user } = renderApp(`/room/${INTERVIEW_ID}`);
    const speaker = await waitForQuestion(Q1);
    typingDone(speaker);
    await waitFor(() => expect(answerBox()).toBeEnabled());
    await user.type(answerBox(), '제 답변입니다{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('AI 응답 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요');
    await waitFor(() => expect(lastSay()).toEqual({ speakerId: speaker, text: APOLOGY_TEXT, tag: null }));
    // 다시 답할 수 있고, 입력은 그대로
    await waitFor(() => expect(answerBox()).toBeEnabled());
    expect(answerBox()).toHaveValue('제 답변입니다');
    expect(reacts()).toEqual([]);
  });

  it('showsBackendDownMessageWhenCreateFails', async () => {
    server.use(api.create(() => new HttpResponse('<html>502 Bad Gateway</html>', { status: 502 })));
    const { user } = renderApp('/room/new?tier=LARGE');
    await waitFor(() => expect(lastSay()?.speakerId).toBe('large-1'));
    typingDone('large-1');

    expect(await screen.findByRole('alert')).toHaveTextContent('백엔드 서버에 연결할 수 없습니다 (localhost:8080 실행 확인)');
    await waitFor(() => expect(lastSay()).toEqual({ speakerId: 'large-1', text: APOLOGY_TEXT, tag: null }));
    expect(location()).toBe('/room/new?tier=LARGE');

    // 다시 시도 → 성공
    server.use(
      api.create(() => HttpResponse.json({ interviewId: INTERVIEW_ID, questions: [] })),
      api.detail(() => HttpResponse.json(withTier(detail(THREE_QUESTIONS), 'LARGE'))),
    );
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(location()).toBe(`/room/${INTERVIEW_ID}`));
    await waitForQuestion(Q1);
  });

  it('finishesAndMovesToResult', async () => {
    let finished = false;
    server.use(
      api.detail(() =>
        HttpResponse.json(
          detail(THREE_QUESTIONS.map((q) => ({ ...q, answer: '답' })), finished ? 'FINISHED' : 'IN_PROGRESS'),
        ),
      ),
      api.finish(() => {
        finished = true;
        return HttpResponse.json({ total: 78, pass: true, summary: '', strengths: [], weaknesses: [], items: [] });
      }),
    );
    const { user } = renderApp(`/room/${INTERVIEW_ID}`);

    await waitFor(() => expect(lastSay()).toEqual({ speakerId: 'sme-1', text: FAREWELL_TEXT, tag: null }));
    expect(answerBox()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '면접 종료' }));

    await waitFor(() => expect(location()).toBe(`/interviews/${INTERVIEW_ID}/result`));
    // 평가 중에는 면접관 전원 메모
    expect(reacts().filter((r) => r.kind === 'memo').map((r) => r.speakerId)).toEqual(['sme-1', 'sme-2']);
  });

  it('redirectsWhenEntryInvalid', async () => {
    renderApp('/room/new?tier=HUGE');
    await waitFor(() => expect(location()).toBe('/town/pangyo'));
    cleanup();

    window.localStorage.clear();
    renderApp('/room/new?tier=SME');
    await waitFor(() => expect(location()).toBe('/character'));
  });
});
