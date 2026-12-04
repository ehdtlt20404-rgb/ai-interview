package com.aiJob.ai_interview.controller;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.AnswerRequest;
import com.aiJob.ai_interview.dto.FinishRequest;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.FollowUpResponse;
import com.aiJob.ai_interview.dto.StartRequest;
import com.aiJob.ai_interview.dto.StartResponse;
import com.aiJob.ai_interview.service.InterviewService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/interview")
public class InterviewController {

    private final InterviewService interviewService;

    public InterviewController(InterviewService interviewService) {
        this.interviewService = interviewService;
    }

    @PostMapping("/start")
    public StartResponse start(@Valid @RequestBody StartRequest request) {
        return interviewService.start(request.context());
    }

    @PostMapping("/answer")
    public FollowUpResponse answer(@Valid @RequestBody AnswerRequest request) {
        return interviewService.answer(request);
    }

    @PostMapping("/finish")
    public FinishResponse finish(@Valid @RequestBody FinishRequest request) {
        return interviewService.finish(request.context(), request.qaList());
    }
}
