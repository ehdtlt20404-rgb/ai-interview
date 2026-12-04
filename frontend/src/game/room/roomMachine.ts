/**
 * 면접실 진행 상태 머신. 순수 reducer (Phaser·React 의존 없음).
 * 잘못된 상태의 이벤트는 무시하고 같은 상태를 돌려준다.
 */
export const ROOM_PHASES = [
  'ENTERING',
  'GREETING',
  'LOADING',
  'LOAD_FAILED',
  'ASKING',
  'WAITING_ANSWER',
  'SUBMITTING',
  'REACTING',
  'FINISH_READY',
  'EVALUATING',
  'DONE',
] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];

export type RoomEvent =
  /** 페이드인 끝. 새 면접이면 인사, 복구면 바로 상태 불러오기 */
  | { type: 'FADE_DONE'; greet: boolean }
  /** 인사 말풍선 끝 */
  | { type: 'GREETED' }
  /** 면접 생성·상세 로드 완료. 남은 질문이 있으면 질문, 없으면 종료 준비 */
  | { type: 'LOADED'; hasQuestion: boolean }
  | { type: 'LOAD_FAILED' }
  | { type: 'RETRY_LOAD' }
  /** 질문 말풍선 타이핑 끝 */
  | { type: 'TYPING_DONE' }
  | { type: 'SUBMIT' }
  | { type: 'SUBMIT_OK' }
  | { type: 'SUBMIT_FAILED' }
  /** 반응 연출 끝. 다음 질문이 있으면 질문, 없으면 종료 준비 */
  | { type: 'REACT_DONE'; hasQuestion: boolean }
  /** 서버 상태가 바뀜(충돌 재동기화 등). 답변 대기 중에만 다시 묻는다 */
  | { type: 'SYNCED'; hasQuestion: boolean }
  | { type: 'FINISH' }
  | { type: 'FINISH_FAILED' }
  | { type: 'EVALUATED' };

export interface RoomState {
  phase: RoomPhase;
  /** 직전 상태와 이 상태로 오게 한 이벤트 (로그용) */
  previous: RoomPhase | null;
  event: RoomEvent['type'] | null;
  /** 질문(ASKING)에 들어간 횟수. 같은 질문을 다시 물을 때도 연출을 새로 하도록 */
  askCount: number;
}

export const INITIAL_ROOM_STATE: RoomState = { phase: 'ENTERING', previous: null, event: null, askCount: 0 };

const askOrFinish = (hasQuestion: boolean): RoomPhase => (hasQuestion ? 'ASKING' : 'FINISH_READY');

function next(phase: RoomPhase, event: RoomEvent): RoomPhase | null {
  switch (event.type) {
    case 'FADE_DONE':
      return phase === 'ENTERING' ? (event.greet ? 'GREETING' : 'LOADING') : null;
    case 'GREETED':
      return phase === 'GREETING' ? 'LOADING' : null;
    case 'LOADED':
      return phase === 'LOADING' ? askOrFinish(event.hasQuestion) : null;
    case 'LOAD_FAILED':
      return phase === 'LOADING' ? 'LOAD_FAILED' : null;
    case 'RETRY_LOAD':
      return phase === 'LOAD_FAILED' ? 'LOADING' : null;
    case 'TYPING_DONE':
      return phase === 'ASKING' ? 'WAITING_ANSWER' : null;
    case 'SUBMIT':
      return phase === 'WAITING_ANSWER' ? 'SUBMITTING' : null;
    case 'SUBMIT_OK':
      return phase === 'SUBMITTING' ? 'REACTING' : null;
    case 'SUBMIT_FAILED':
      return phase === 'SUBMITTING' ? 'WAITING_ANSWER' : null;
    case 'REACT_DONE':
      return phase === 'REACTING' ? askOrFinish(event.hasQuestion) : null;
    case 'SYNCED':
      return phase === 'WAITING_ANSWER' || phase === 'FINISH_READY' ? askOrFinish(event.hasQuestion) : null;
    case 'FINISH':
      return phase === 'FINISH_READY' ? 'EVALUATING' : null;
    case 'FINISH_FAILED':
      return phase === 'EVALUATING' ? 'FINISH_READY' : null;
    case 'EVALUATED':
      return phase === 'EVALUATING' ? 'DONE' : null;
  }
}

export function roomReducer(state: RoomState, event: RoomEvent): RoomState {
  const to = next(state.phase, event);
  if (to === null) {
    return state;
  }
  return {
    phase: to,
    previous: state.phase,
    event: event.type,
    askCount: to === 'ASKING' ? state.askCount + 1 : state.askCount,
  };
}

/** 입력창을 쓸 수 있는 상태 */
export function canAnswer(phase: RoomPhase): boolean {
  return phase === 'WAITING_ANSWER';
}
