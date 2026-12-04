package com.aiJob.ai_interview.dto;

import java.util.List;

public record FinishResponse(
        int total,
        boolean pass,
        String summary,
        List<String> strengths,
        List<String> weaknesses,
        List<ItemEvaluation> items
) {
}
