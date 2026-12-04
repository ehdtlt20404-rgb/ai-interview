package com.aiJob.ai_interview.exception;

/** 면접에 해당 qid 질문이 없음 */
public class QuestionNotFoundException extends RuntimeException {

    public QuestionNotFoundException(String message) {
        super(message);
    }
}
