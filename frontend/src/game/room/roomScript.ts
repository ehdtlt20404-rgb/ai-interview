/** 면접실 대사와 연출 시간 */

/** 연출 시간. 테스트에서만 줄여 쓴다 */
export const ROOM_TIMINGS = {
  /** 씬 준비(room:ready)를 기다리는 최대 시간. 안 오면(WebGL 실패 등) 그냥 진행 */
  enterTimeoutMs: 3000,
  greetPauseMs: 400,
  reactMs: 800,
  evaluatingMemoMs: 1500,
};

export const greetingText = (name: string) => `안녕하세요, ${name}님. 앉으세요.`;
export const FAREWELL_TEXT = '수고하셨습니다. 면접을 마치겠습니다.';
export const APOLOGY_TEXT = '잠시 문제가 생겼네요. 다시 시도해 주세요.';
export const LOADING_THINK_LABEL = '서류 검토 중';
export const ANSWER_THINK_LABEL = '음…';
