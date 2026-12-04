package com.aiJob.ai_interview.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * @param follow     지금 질문이 꼬리질문인지
 * @param followUsed 지금까지 사용한 꼬리질문 수 (클라이언트가 보관)
 */
public record AnswerRequest(
        @Valid @NotNull InterviewContext context,
        @NotBlank String questionId,
        @NotBlank @Size(max = 500) String question,
        @NotBlank @Size(max = 2000) String answer,
        boolean follow,
        @Min(0) int followUsed
) {
}
