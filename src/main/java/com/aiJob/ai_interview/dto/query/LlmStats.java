package com.aiJob.ai_interview.dto.query;

import java.time.LocalDate;
import java.util.List;

/**
 * GET /api/stats/llm 응답. rows는 날짜 내림차순 → op 오름차순.
 *
 * @param from 집계 시작일 (오늘 포함 days일)
 */
public record LlmStats(int days, LocalDate from, List<Row> rows) {

    /**
     * @param avgMs 평균 소요 시간 (소수 첫째 자리)
     */
    public record Row(LocalDate date, String op, long calls, long inTok, long outTok, double avgMs,
                      long failures, long truncated) {
    }
}
