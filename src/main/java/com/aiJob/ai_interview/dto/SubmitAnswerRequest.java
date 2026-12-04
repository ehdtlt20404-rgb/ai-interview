package com.aiJob.ai_interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * POST /api/interviews/{id}/answers 요청. 질문 내용·꼬리질문 여부·사용 횟수는 서버(DB) 값을 쓴다.
 *
 * @param questionId 질문 id (q1, q2-f ...)
 */
public record SubmitAnswerRequest(
        @NotBlank @Size(max = 20) String questionId,
        @NotBlank @Size(max = 2000) String answer
) {
}
