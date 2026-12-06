package com.aiJob.ai_interview.controller.admin;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.query.InterviewStats;
import com.aiJob.ai_interview.dto.query.LlmStats;
import com.aiJob.ai_interview.dto.query.stats.LlmDaily;
import com.aiJob.ai_interview.dto.query.stats.StatsBreakdown;
import com.aiJob.ai_interview.dto.query.stats.StatsLevels;
import com.aiJob.ai_interview.dto.query.stats.StatsOverview;
import com.aiJob.ai_interview.service.AdminStatsService;
import com.aiJob.ai_interview.service.InterviewQueryService;

/** 관리자: 통계 (ROLE_ADMIN). 예전 /api/stats/** 는 없앴다 (404) */
@RestController
@RequestMapping("/api/admin/stats")
public class AdminStatsController {

    private final InterviewQueryService queryService;
    private final AdminStatsService statsService;

    public AdminStatsController(InterviewQueryService queryService, AdminStatsService statsService) {
        this.queryService = queryService;
        this.statsService = statsService;
    }

    // ===== 대시보드 그래프 (6-C). days: 0 = 전체, 1~365 =====

    /** 요약 카드 + 점수 히스토그램(10점 단위) + 일별 건수(완료/진행 중) */
    @GetMapping("/overview")
    public StatsOverview overview(@RequestParam(name = "days", defaultValue = "30") int days) {
        return statsService.overview(days);
    }

    /** 회사 규모·지역·분야별 건수·평균 점수·합격률 */
    @GetMapping("/breakdown")
    public StatsBreakdown breakdown(@RequestParam(name = "days", defaultValue = "30") int days) {
        return statsService.breakdown(days);
    }

    /** 답변 레벨 L0~L4 분포 (tier 필터) + tier별 평균 꼬리질문 수 */
    @GetMapping("/levels")
    public StatsLevels levels(@RequestParam(name = "days", defaultValue = "30") int days,
                              @RequestParam(name = "tier", required = false) CompanyTier tier) {
        return statsService.levels(days, tier);
    }

    /** LLM 일별 호출·토큰 + op별 평균 ms·실패·잘림 비율 */
    @GetMapping("/llm/daily")
    public LlmDaily llmDaily(@RequestParam(name = "days", defaultValue = "30") int days) {
        return statsService.llmDaily(days);
    }

    /** 일별·op별 LLM 호출 통계 (op=reevaluate 포함). days 1~90 */
    @GetMapping("/llm")
    public LlmStats llm(@RequestParam(name = "days", defaultValue = "7") int days) {
        return queryService.llmStats(days);
    }

    /** 면접 통계: 회사 규모별 + 지역별 + 분야별. days 1~365 (면접 생성일 기준) */
    @GetMapping("/interviews")
    public InterviewStats interviews(@RequestParam(name = "days", defaultValue = "30") int days) {
        return queryService.interviewStats(days);
    }
}
