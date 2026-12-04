package com.aiJob.ai_interview.exception;

/** 이미 평가 중(EVALUATING)이거나 완료(FINISHED)된 면접에 평가 요청 */
public class InterviewAlreadyFinishedException extends RuntimeException {

    public InterviewAlreadyFinishedException(String message) {
        super(message);
    }
}
