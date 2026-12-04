package com.aiJob.ai_interview.exception;

/**
 * LLM 연동 실패. message에는 API 키나 LLM 원문 응답을 담지 않는다.
 */
public class LlmException extends RuntimeException {

    public enum Type {
        /** LLM API 오류/타임아웃 → 502 LLM_API_ERROR */
        API_ERROR,
        /** 429 → 503 LLM_RATE_LIMITED */
        RATE_LIMITED,
        /** 응답 JSON 파싱 실패 → 502 LLM_PARSE_ERROR */
        PARSE_ERROR
    }

    private final Type type;

    public LlmException(Type type, String message) {
        super(message);
        this.type = type;
    }

    public LlmException(Type type, String message, Throwable cause) {
        super(message, cause);
        this.type = type;
    }

    public Type getType() {
        return type;
    }
}
