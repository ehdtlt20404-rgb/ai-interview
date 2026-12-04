package com.aiJob.ai_interview.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.CreateInterviewResponse;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.SubmitAnswerRequest;
import com.aiJob.ai_interview.dto.SubmitAnswerResponse;
import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.query.InterviewDetail;
import com.aiJob.ai_interview.dto.query.InterviewSummary;
import com.aiJob.ai_interview.dto.query.PageResponse;
import com.aiJob.ai_interview.service.InterviewQueryService;
import com.aiJob.ai_interview.service.InterviewService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/interviews")
public class InterviewController {

    private final InterviewService interviewService;
    private final InterviewQueryService queryService;

    public InterviewController(InterviewService interviewService, InterviewQueryService queryService) {
        this.interviewService = interviewService;
        this.queryService = queryService;
    }

    /** 목록 (최신순). size 1~50, tier·pass·domain·region 필터 선택 */
    @GetMapping
    public PageResponse<InterviewSummary> list(@RequestParam(name = "page", defaultValue = "0") int page,
                                               @RequestParam(name = "size", defaultValue = "10") int size,
                                               @RequestParam(name = "tier", required = false) CompanyTier tier,
                                               @RequestParam(name = "pass", required = false) Boolean pass,
                                               @RequestParam(name = "domain", required = false) CompanyDomain domain,
                                               @RequestParam(name = "region", required = false) String region) {
        return queryService.list(page, size, tier, pass, domain, region);
    }

    /** 상세: 컨텍스트 + 질문·답변·평가 + 결과 */
    @GetMapping("/{id}")
    public InterviewDetail detail(@PathVariable("id") String id) {
        return queryService.detail(id);
    }

    /** 면접 생성 + 질문 생성 */
    @PostMapping
    public CreateInterviewResponse create(@Valid @RequestBody InterviewContext context) {
        return interviewService.start(context);
    }

    /** 답변 저장 + 꼬리질문 판단 */
    @PostMapping("/{id}/answers")
    public SubmitAnswerResponse answer(@PathVariable("id") String id, @Valid @RequestBody SubmitAnswerRequest request) {
        return interviewService.answer(id, request);
    }

    /** DB에 저장된 질문/답변으로 최종 평가 */
    @PostMapping("/{id}/finish")
    public FinishResponse finish(@PathVariable("id") String id) {
        return interviewService.finish(id);
    }
}
