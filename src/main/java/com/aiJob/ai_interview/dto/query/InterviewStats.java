package com.aiJob.ai_interview.dto.query;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import com.aiJob.ai_interview.dto.CompanyTier;

/**
 * GET /api/stats/interviews 응답. tiers는 CompanyTier 전체를 enum 순서로 (면접이 없으면 0/null).
 *
 * @param from 집계 시작일 (면접 생성일 기준, 오늘 포함 days일)
 */
public record InterviewStats(int days, LocalDate from, List<TierStat> tiers) {

    /**
     * @param interviews        기간 내 생성된 면접 수
     * @param finished          그중 FINISHED 수
     * @param avgTotal          FINISHED 면접 평균 total (없으면 null, 소수 첫째 자리)
     * @param passRate          FINISHED 중 합격 비율 0~1 (없으면 null, 소수 셋째 자리)
     * @param avgFollowUps      면접당 평균 꼬리질문 수 (소수 둘째 자리)
     * @param levelDistribution answerLevel이 기록된 답변 중 L0~L4 비율 0~1 (키는 항상 L0~L4)
     */
    public record TierStat(CompanyTier tier, long interviews, long finished, Double avgTotal, Double passRate,
                           double avgFollowUps, long classifiedAnswers, Map<String, Double> levelDistribution) {
    }
}
