package com.aiJob.ai_interview.controller.admin;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.query.InterviewSummary;
import com.aiJob.ai_interview.dto.query.PageResponse;
import com.aiJob.ai_interview.service.InterviewListFilter;
import com.aiJob.ai_interview.service.InterviewQueryService;

/** 관리자: 면접 이력 목록 (ROLE_ADMIN, SecurityConfig). 상세는 공개 GET /api/interviews/{id}를 같이 쓴다 */
@RestController
@RequestMapping("/api/admin/interviews")
public class AdminInterviewController {

    static final String DEFAULT_PAGE_SIZE = "20";

    private final InterviewQueryService queryService;

    public AdminInterviewController(InterviewQueryService queryService) {
        this.queryService = queryService;
    }

    /** 최신순. size 1~50(기본 20), 필터는 모두 선택: tier·pass·domain·region·companyId·from~to(면접 생성일, 양끝 포함) */
    @GetMapping
    public PageResponse<InterviewSummary> list(@RequestParam(name = "page", defaultValue = "0") int page,
                                               @RequestParam(name = "size", defaultValue = DEFAULT_PAGE_SIZE) int size,
                                               @RequestParam(name = "tier", required = false) CompanyTier tier,
                                               @RequestParam(name = "pass", required = false) Boolean pass,
                                               @RequestParam(name = "domain", required = false) CompanyDomain domain,
                                               @RequestParam(name = "region", required = false) String region,
                                               @RequestParam(name = "companyId", required = false) String companyId,
                                               @RequestParam(name = "from", required = false)
                                               @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                               @RequestParam(name = "to", required = false)
                                               @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return queryService.list(page, size, new InterviewListFilter(tier, pass, domain, region, companyId, from, to));
    }
}
