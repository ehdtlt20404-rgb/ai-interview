package com.aiJob.ai_interview.domain;

/** finish 결과 중 문항 1개 평가. qid로 질문에 매칭한다. */
public record QuestionEvaluation(String qid, int score, String feedback, String better) {
}
