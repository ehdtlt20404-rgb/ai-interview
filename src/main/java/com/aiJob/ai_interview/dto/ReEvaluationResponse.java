package com.aiJob.ai_interview.dto;

import java.util.IntSummaryStatistics;
import java.util.List;

/**
 * 재평가 결과 (점수 일관성 측정용).
 *
 * @param totals 회차별 total (clamp 적용 후)
 * @param mean   평균 (소수 첫째 자리 반올림)
 * @param range  max - min
 */
public record ReEvaluationResponse(List<Integer> totals, double mean, int min, int max, int range) {

    public static ReEvaluationResponse of(List<Integer> totals) {
        IntSummaryStatistics stats = totals.stream().mapToInt(Integer::intValue).summaryStatistics();
        double mean = Math.round(stats.getAverage() * 10) / 10.0;
        return new ReEvaluationResponse(List.copyOf(totals), mean, stats.getMin(), stats.getMax(),
                stats.getMax() - stats.getMin());
    }
}
