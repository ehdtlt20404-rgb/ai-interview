package com.aiJob.ai_interview.dto.query.stats;

import java.time.LocalDate;
import java.util.List;

import com.aiJob.ai_interview.dto.CompanyTier;

/**
 * GET /api/admin/stats/levels 응답: 답변 레벨 분포(tier 필터) + tier별 평균 꼬리질문 수.
 *
 * @param tier       레벨 분포 필터 (null = 전체)
 * @param classified 분류된 답변 수
 * @param levels     L0~L4 항상 5개
 * @param followUps  tier 전체 (enum 순서)
 */
public record StatsLevels(int days, LocalDate from, CompanyTier tier, long classified, List<Level> levels,
                          List<FollowUps> followUps) {

    /** @param ratio 0~1 (소수 셋째 자리) */
    public record Level(String level, long count, double ratio) {
    }

    /** @param avgFollowUps 면접당 평균 꼬리질문 수 (소수 둘째 자리) */
    public record FollowUps(CompanyTier tier, long interviews, long followUps, double avgFollowUps) {
    }
}
