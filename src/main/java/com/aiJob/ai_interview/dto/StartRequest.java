package com.aiJob.ai_interview.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

public record StartRequest(@NotNull @Valid InterviewContext context) {
}
