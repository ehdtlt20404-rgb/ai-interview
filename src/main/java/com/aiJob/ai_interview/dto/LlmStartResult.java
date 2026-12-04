package com.aiJob.ai_interview.dto;

import java.util.List;

/** LLM start 응답 매핑용 (내부). */
public record LlmStartResult(List<LlmQuestion> questions) {
}
