package com.aiJob.ai_interview.dto.query.stats;

import java.time.LocalDate;
import java.util.List;

import com.aiJob.ai_interview.dto.query.InterviewStats.GroupStat;

/**
 * GET /api/admin/stats/breakdown 응답: 회사 규모·지역·분야별 면접 수·평균 점수·합격률 (전체 항목, 0 포함).
 * 지역·분야는 카탈로그 회사로 본 면접만 (빠른 모드 제외)
 */
public record StatsBreakdown(int days, LocalDate from, List<GroupStat> tiers, List<GroupStat> regions,
                             List<GroupStat> domains) {
}
