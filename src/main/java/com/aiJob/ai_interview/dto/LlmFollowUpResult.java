package com.aiJob.ai_interview.dto;

/** LLM answer(꼬리질문 판단) 응답 매핑용 (내부). */
public record LlmFollowUpResult(Boolean needFollow, String question, String intent) {
}
