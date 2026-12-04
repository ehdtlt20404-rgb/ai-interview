package com.aiJob.ai_interview.exception;

/** IN_PROGRESS가 아닌 면접에 대한 진행 작업 */
public class InterviewNotInProgressException extends RuntimeException {

    public InterviewNotInProgressException(String message) {
        super(message);
    }
}
