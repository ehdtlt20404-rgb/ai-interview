package com.aiJob.ai_interview.dto;

import java.util.List;

/**
 * LLM finish 응답 매핑용 (내부). pass는 받아도 사용하지 않는다 (서버에서 total로 재계산).
 */
public record LlmFinishResult(
        Integer total,
        Boolean pass,
        String summary,
        List<String> strengths,
        List<String> weaknesses,
        List<ItemEvaluation> items
) {
}
