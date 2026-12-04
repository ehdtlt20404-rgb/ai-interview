package com.aiJob.ai_interview.dto;

/**
 * LLM answer(답변 수준 분류) 응답 매핑용 (내부). LLM은 꼬리질문 여부를 결정하지 않는다.
 *
 * @param level             "L0" ~ "L4"
 * @param gap               부족한 부분 한 줄
 * @param followUpCandidate 꼬리질문 후보 (L0이면 빈 값). 서버 정책이 ASK일 때만 사용
 * @param intent            후보 꼬리질문의 의도
 */
public record LlmAnswerAssessment(String level, String gap, String followUpCandidate, String intent) {
}
