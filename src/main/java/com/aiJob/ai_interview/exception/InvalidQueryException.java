package com.aiJob.ai_interview.exception;

/** 조회 파라미터(page, size, days 등) 범위 오류 → 400 INVALID_INPUT */
public class InvalidQueryException extends RuntimeException {

    public InvalidQueryException(String message) {
        super(message);
    }
}
