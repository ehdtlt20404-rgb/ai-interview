package com.aiJob.ai_interview.domain;

public enum InterviewStatus {
    /** 질문/답변 진행 중 */
    IN_PROGRESS,
    /** LLM 평가 호출 중 */
    EVALUATING,
    /** 평가 완료 */
    FINISHED,
    /** 평가 실패 (재평가 가능) */
    FAILED
}
