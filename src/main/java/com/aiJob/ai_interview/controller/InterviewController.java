package com.aiJob.ai_interview.controller;

import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.CreateInterviewResponse;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.SubmitAnswerRequest;
import com.aiJob.ai_interview.dto.SubmitAnswerResponse;
import com.aiJob.ai_interview.service.InterviewService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/interviews")
public class InterviewController {

    private final InterviewService interviewService;

    public InterviewController(InterviewService interviewService) {
        this.interviewService = interviewService;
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
