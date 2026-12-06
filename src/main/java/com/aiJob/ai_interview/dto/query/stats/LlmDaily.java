package com.aiJob.ai_interview.dto.query.stats;

import java.time.LocalDate;
import java.util.List;

/**
 * GET /api/admin/stats/llm/daily 응답: 일별 호출·토큰 + op별 평균 응답시간·실패·잘림 비율.
 *
 * @param daily from부터 오늘까지 하루씩 (빈 날도 0, 최근 최대 365일)
 */
public record LlmDaily(int days, LocalDate from, List<Day> daily, List<Op> ops) {

    public record Day(LocalDate date, long calls, long inTok, long outTok) {
    }

    /** @param avgMs 소수 첫째 자리, failureRate·truncatedRate 0~1 (소수 셋째 자리) */
    public record Op(String op, long calls, double avgMs, long failures, long truncated, double failureRate,
                     double truncatedRate) {
    }
}
