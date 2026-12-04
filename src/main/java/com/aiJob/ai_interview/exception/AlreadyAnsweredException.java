package com.aiJob.ai_interview.exception;

/** 이미 답변한 질문에 다시 답변 */
public class AlreadyAnsweredException extends RuntimeException {

    public AlreadyAnsweredException(String message) {
        super(message);
    }
}
