package com.aiJob.ai_interview.llm;

/**
 * LLM 응답 파싱/검증 실패 (llm 패키지 내부용).
 * 외부로는 LlmJsonCaller가 LlmException(LLM_PARSE_ERROR)로 바꿔 던진다.
 */
class LlmJsonParseException extends RuntimeException {

    LlmJsonParseException(String message) {
        super(message);
    }

    LlmJsonParseException(String message, Throwable cause) {
        super(message, cause);
    }
}
