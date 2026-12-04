package com.aiJob.ai_interview.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** start/answer/finish 공통 면접 설정. 클라이언트가 보관하고 매 요청마다 보낸다. */
public record InterviewContext(
        @NotBlank @Size(max = 50) String role,
        @NotNull Career career,
        @NotNull InterviewType type,
        @NotNull Level level,
        @Min(3) @Max(10) int count,
        @Size(max = 2000) String resume
) {
}
