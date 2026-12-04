package com.aiJob.ai_interview.controller;

import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.ReEvaluationResponse;
import com.aiJob.ai_interview.service.InterviewService;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/**
 * 개발용 API. local 프로필에서만 등록되며, 그 외 프로필에서는 경로 자체가 없어 404.
 */
@Profile("local")
@RestController
@RequestMapping("/api/dev/interviews")
public class DevInterviewController {

    private final InterviewService interviewService;

    public DevInterviewController(InterviewService interviewService) {
        this.interviewService = interviewService;
    }

    /** FINISHED 면접의 저장된 문답으로 평가만 times번 다시 돌려 점수 분포를 본다 (DB의 면접 데이터는 변경 안 함) */
    @PostMapping("/{id}/re-evaluate")
    public ReEvaluationResponse reEvaluate(@PathVariable("id") String id,
                                           @RequestParam(name = "times", defaultValue = "5") @Min(1) @Max(10) int times) {
        return interviewService.reEvaluate(id, times);
    }
}
