import { describe, expect, it } from 'vitest';

import { INTERVIEWER_PANELS, type PanelMember } from '../character/interviewerPanels';
import { assignAll, assignInterviewer, type AssignableQuestion } from './assignInterviewer';
import { INTERVIEWER_Y, clampLines, maxLinesFor } from './roomLayout';
import { INITIAL_ROOM_STATE, roomReducer, type RoomEvent, type RoomPhase, type RoomState } from './roomMachine';

const base = (id: string, category = '기술'): AssignableQuestion => ({ id, category, follow: false, parentId: null });
const follow = (parentId: string, category = '기술'): AssignableQuestion => ({
  id: `${parentId}-f`,
  category,
  follow: true,
  parentId,
});
const roleOf = (panel: readonly PanelMember[], id: string) => panel.find((m) => m.id === id)?.role;

describe('assignInterviewer', () => {
  it('assignsSameSpeakerForFollowUp', () => {
    const panel = INTERVIEWER_PANELS.LARGE;
    for (const parentSpeaker of panel.map((m) => m.id)) {
      expect(assignInterviewer(follow('q1'), panel, parentSpeaker)).toEqual({ speakerId: parentSpeaker, reason: 'followup' });
    }
    // 목록 전체로 계산해도 꼬리질문은 부모와 같은 사람
    const all = assignAll([base('q1'), follow('q1'), base('q2', '경험'), follow('q2', '경험'), base('q3')], panel);
    expect(all.get('q1-f')).toEqual({ speakerId: all.get('q1')!.speakerId, reason: 'followup' });
    expect(all.get('q2-f')!.speakerId).toBe(all.get('q2')!.speakerId);
  });

  it('assignsEligibleRoleForTechQuestion', () => {
    for (const tier of ['STARTUP', 'SME', 'SI', 'MID', 'LARGE'] as const) {
      const panel = INTERVIEWER_PANELS[tier];
      for (let i = 0; i < 30; i++) {
        const a = assignInterviewer(base(`q${i}`), panel, null);
        expect(a.reason).toBe('hash');
        expect(roleOf(panel, a.speakerId), `${tier} q${i}`).toBe('TECH');
      }
    }
    // 경험은 MANAGER·LEAD_EXEC, AI활용은 TECH·MANAGER
    const large = INTERVIEWER_PANELS.LARGE;
    expect(roleOf(large, assignInterviewer(base('x', '경험'), large, null).speakerId)).toBe('LEAD_EXEC');
    const mid = INTERVIEWER_PANELS.MID;
    for (let i = 0; i < 20; i++) {
      expect(['TECH', 'MANAGER']).toContain(roleOf(mid, assignInterviewer(base(`a${i}`, 'AI활용'), mid, null).speakerId));
    }
  });

  it('avoidsSameSpeakerTwiceWhenPossible', () => {
    // 대기업 기술 후보는 2명(정책임·강선임): 직전 사람이면 다른 사람으로
    const panel = INTERVIEWER_PANELS.LARGE;
    for (let i = 0; i < 30; i++) {
      const q = base(`q${i}`);
      const first = assignInterviewer(q, panel, null).speakerId;
      const second = assignInterviewer(q, panel, first).speakerId;
      expect(second).not.toBe(first);
      expect(roleOf(panel, second)).toBe('TECH');
    }
    // 후보가 1명뿐이면 같은 사람이 연속으로 묻는다 (중소 기술 = 오대리)
    const sme = INTERVIEWER_PANELS.SME;
    const only = assignInterviewer(base('q1'), sme, null).speakerId;
    expect(assignInterviewer(base('q2'), sme, only).speakerId).toBe(only);
    // 전체 목록: 대기업 기술 질문 연속이면 번갈아
    const all = assignAll(['q1', 'q2', 'q3', 'q4', 'q5'].map((id) => base(id)), panel);
    const speakers = [...all.values()].map((a) => a.speakerId);
    for (let i = 1; i < speakers.length; i++) {
      expect(speakers[i]).not.toBe(speakers[i - 1]);
    }
  });

  it('fallsBackToWholePanelWhenNoRoleMatches', () => {
    const mid = INTERVIEWER_PANELS.MID;
    // 인성(규칙 없음)·모르는 카테고리 → 전원 중에서
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const a = assignInterviewer(base(`p${i}`, '인성'), mid, null);
      expect(a.reason).toBe('fallback');
      seen.add(a.speakerId);
    }
    expect(seen.size).toBe(mid.length); // HR도 뽑힌다
    expect(assignInterviewer(base('z', '알수없음'), mid, null).reason).toBe('fallback');
    // 기술인데 TECH·MANAGER가 없는 패널
    const hrOnly = mid.filter((m) => m.role === 'HR');
    expect(assignInterviewer(base('q1'), hrOnly, null)).toEqual({ speakerId: hrOnly[0]!.id, reason: 'fallback' });
  });

  it('assignmentIsDeterministicAcrossReload', () => {
    const panel = INTERVIEWER_PANELS.LARGE;
    const questions = [base('q1'), follow('q1'), base('q2', '경험'), base('q3', 'AI활용'), base('q4', '인성'), base('q5')];
    const first = assignAll(questions, panel);
    // 새로고침 = 같은 목록으로 다시 계산 (저장 없음)
    const again = assignAll(JSON.parse(JSON.stringify(questions)), panel);
    expect([...again.entries()]).toEqual([...first.entries()]);
    // 앞부분만 있을 때(진행 중 복구)도 이미 나온 질문의 화자는 같다
    const partial = assignAll(questions.slice(0, 3), panel);
    for (const [id, a] of partial) {
      expect(a).toEqual(first.get(id));
    }
  });
});

function run(events: RoomEvent[], from: RoomState = INITIAL_ROOM_STATE): RoomPhase[] {
  const phases: RoomPhase[] = [];
  let state = from;
  for (const e of events) {
    state = roomReducer(state, e);
    phases.push(state.phase);
  }
  return phases;
}

describe('roomMachine', () => {
  it('machineFollowsHappyPathFromEnteringToDone', () => {
    expect(
      run([
        { type: 'FADE_DONE', greet: true },
        { type: 'GREETED' },
        { type: 'LOADED', hasQuestion: true },
        { type: 'TYPING_DONE' },
        { type: 'SUBMIT' },
        { type: 'SUBMIT_OK' },
        { type: 'REACT_DONE', hasQuestion: false },
        { type: 'FINISH' },
        { type: 'EVALUATED' },
      ]),
    ).toEqual(['GREETING', 'LOADING', 'ASKING', 'WAITING_ANSWER', 'SUBMITTING', 'REACTING', 'FINISH_READY', 'EVALUATING', 'DONE']);

    // 복구: 인사 없이 바로 불러오기
    expect(run([{ type: 'FADE_DONE', greet: false }, { type: 'LOADED', hasQuestion: true }])).toEqual(['LOADING', 'ASKING']);
    // 로그용 직전 상태·이벤트
    const s = roomReducer(INITIAL_ROOM_STATE, { type: 'FADE_DONE', greet: true });
    expect(s).toEqual({ phase: 'GREETING', previous: 'ENTERING', event: 'FADE_DONE', askCount: 0 });
  });

  it('machineGoesToFinishReadyAfterLastAnswer', () => {
    const asking = run([{ type: 'FADE_DONE', greet: false }, { type: 'LOADED', hasQuestion: true }]);
    expect(asking.at(-1)).toBe('ASKING');
    let state = [
      { type: 'FADE_DONE', greet: false },
      { type: 'LOADED', hasQuestion: true },
      { type: 'TYPING_DONE' },
      { type: 'SUBMIT' },
      { type: 'SUBMIT_OK' },
    ].reduce<RoomState>((s, e) => roomReducer(s, e as RoomEvent), INITIAL_ROOM_STATE);
    // 다음 질문(꼬리질문 포함)이 있으면 다시 질문, 질문 횟수 증가
    const again = roomReducer(state, { type: 'REACT_DONE', hasQuestion: true });
    expect(again.phase).toBe('ASKING');
    expect(again.askCount).toBe(2);
    state = roomReducer(state, { type: 'REACT_DONE', hasQuestion: false });
    expect(state.phase).toBe('FINISH_READY');
    // 이미 다 답한 면접을 복구하면 바로 종료 준비
    expect(run([{ type: 'FADE_DONE', greet: false }, { type: 'LOADED', hasQuestion: false }]).at(-1)).toBe('FINISH_READY');
    // 종료 실패 → 다시 종료 준비
    expect(run([{ type: 'FINISH' }, { type: 'FINISH_FAILED' }], state)).toEqual(['EVALUATING', 'FINISH_READY']);
  });

  it('machineReturnsToWaitingOnSubmitError', () => {
    const phases = run([
      { type: 'FADE_DONE', greet: false },
      { type: 'LOADED', hasQuestion: true },
      { type: 'TYPING_DONE' },
      { type: 'SUBMIT' },
      { type: 'SUBMIT_FAILED' },
      { type: 'SUBMIT' },
      { type: 'SUBMIT_OK' },
    ]);
    expect(phases.slice(3)).toEqual(['SUBMITTING', 'WAITING_ANSWER', 'SUBMITTING', 'REACTING']);
  });

  it('ignoresEventsInWrongPhase', () => {
    // 타이핑 중 제출, 질문 전 반응 끝, 대기 중 종료 등은 무시
    expect(roomReducer(INITIAL_ROOM_STATE, { type: 'SUBMIT' })).toBe(INITIAL_ROOM_STATE);
    const asking = [{ type: 'FADE_DONE', greet: false }, { type: 'LOADED', hasQuestion: true }].reduce<RoomState>(
      (s, e) => roomReducer(s, e as RoomEvent),
      INITIAL_ROOM_STATE,
    );
    for (const e of [{ type: 'SUBMIT' }, { type: 'FINISH' }, { type: 'EVALUATED' }, { type: 'GREETED' }] as RoomEvent[]) {
      expect(roomReducer(asking, e)).toBe(asking);
    }
    // 생성 실패 → 재시도
    expect(run([{ type: 'FADE_DONE', greet: true }, { type: 'GREETED' }, { type: 'LOAD_FAILED' }, { type: 'RETRY_LOAD' }])).toEqual([
      'GREETING',
      'LOADING',
      'LOAD_FAILED',
      'LOADING',
    ]);
  });
});

describe('roomLayout', () => {
  it('fitsBubbleLinesIntoSpaceAboveHead', () => {
    // 면접관 머리 위 공간이면 8줄 그대로
    const head = INTERVIEWER_Y - 36;
    expect(maxLinesFor(head, 66, 21)).toBe(8);
    // 공간이 모자라면 줄여서 말풍선이 화자를 덮지 않는다
    expect(maxLinesFor(120, 66, 21)).toBe(1);
    expect(maxLinesFor(200, 66, 21)).toBe(5);
  });

  it('truncatesWithEllipsisBeyondMaxLines', () => {
    const lines = ['일', '이', '삼', '사', '오', '육', '칠', '팔하하', '구'];
    const out = clampLines(lines);
    expect(out.truncated).toBe(true);
    expect(out.lines).toHaveLength(8);
    expect(out.lines[7]).toBe('팔하…');
  });
});
