package com.aiJob.ai_interview.exception;

/** 미답변 질문이 남은 상태에서 평가 시작 */
public class InterviewIncompleteException extends RuntimeException {

    public InterviewIncompleteException(String message) {
        super(message);
    }
}
