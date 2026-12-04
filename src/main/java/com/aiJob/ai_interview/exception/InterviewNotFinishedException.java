package com.aiJob.ai_interview.exception;

/** 평가 완료(FINISHED) 상태가 필요한 작업(재평가)을 완료 전 면접에 요청 */
public class InterviewNotFinishedException extends RuntimeException {

    public InterviewNotFinishedException(String message) {
        super(message);
    }
}
