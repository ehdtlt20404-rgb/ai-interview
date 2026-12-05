package com.aiJob.ai_interview.controller.admin;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.query.InterviewStats;
import com.aiJob.ai_interview.dto.query.LlmStats;
import com.aiJob.ai_interview.service.InterviewQueryService;

/** 관리자: 통계 (ROLE_ADMIN). 예전 /api/stats/** 는 없앴다 (404) */
@RestController
@RequestMapping("/api/admin/stats")
public class AdminStatsController {

    private final InterviewQueryService queryService;

    public AdminStatsController(InterviewQueryService queryService) {
        this.queryService = queryService;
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
