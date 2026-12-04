package com.aiJob.ai_interview.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** 면접 설정. POST /api/interviews 요청 본문이며, 이후에는 DB에 저장된 값으로 다시 만든다. */
public record InterviewContext(
        @NotBlank @Size(max = 50) String role,
        @NotNull Career career,
        @NotNull InterviewType type,
        @NotNull Level level,
        @Min(3) @Max(10) int count,
        @Size(max = 2000) String resume
) {
}
