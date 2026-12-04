package com.aiJob.ai_interview.exception;

/** 면접 id에 해당하는 면접이 없음 */
public class InterviewNotFoundException extends RuntimeException {

    public InterviewNotFoundException(String message) {
        super(message);
    }
}
