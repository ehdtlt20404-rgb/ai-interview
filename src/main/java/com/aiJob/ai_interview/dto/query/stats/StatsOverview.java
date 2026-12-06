package com.aiJob.ai_interview.dto.query.stats;

import java.time.LocalDate;
import java.util.List;

/**
 * GET /api/admin/stats/overview 응답: 요약 카드 + 점수 히스토그램 + 일별 건수.
 *
 * @param days      요청 기간 (0 = 전체)
 * @param from      집계 시작일 (면접 생성일 기준)
 * @param total     기간 내 면접 수
 * @param finished  그중 평가 완료 수
 * @param avgTotal  완료 면접 평균 점수 (없으면 null, 소수 첫째 자리)
 * @param passRate  완료 중 합격 비율 0~1 (없으면 null, 소수 셋째 자리)
 * @param passScore 합격선 (히스토그램 표시용)
 * @param histogram 0~100을 10점 단위 10칸 (마지막 칸은 90~100)
 * @param daily     from부터 오늘까지 하루씩 (빈 날도 0으로, 최근 최대 365일)
 */
public record StatsOverview(int days, LocalDate from, long total, long finished, Double avgTotal, Double passRate,
                            int passScore, List<Bucket> histogram, List<Day> daily) {

    /** @param from 구간 시작 점수(포함), to 끝 점수(마지막 칸만 100 포함) */
    public record Bucket(int from, int to, long count) {
    }

    /** @param inProgress 완료되지 않은 면접 (진행 중·평가 중) */
    public record Day(LocalDate date, long finished, long inProgress) {
    }
}
