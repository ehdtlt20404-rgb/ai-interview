package com.aiJob.ai_interview.dto;

import java.util.List;

/** POST /api/interviews 응답. 이후 요청은 interviewId로만 면접을 식별한다. */
public record CreateInterviewResponse(String interviewId, List<Question> questions) {
}
