import type { AnswerLevel } from '../api/types';

/** 툴팁용 한 줄 정의 (prompts/IT/answer-level.md 요약: 기술 / 인성·경험) */
export const LEVEL_DEFINITION: Record<AnswerLevel, string> = {
  L0: 'L0 무응답·회피·질문과 무관',
  L1: 'L1 용어만 언급 / 일반론만 말함',
  L2: 'L2 동작을 대략 설명 / 본인 사례는 있으나 구체성 부족',
  L3: 'L3 정확한 정의와 원리 / 사례 + 행동 + 결과',
  L4: 'L4 실무 근거·수치·트레이드오프 / 판단 근거 + 배운 점',
};
