package com.aiJob.ai_interview.llm;

/**
 * LLM 호출 1회의 결과.
 *
 * @param text         응답 content 중 text 블록을 이어붙인 원문
 * @param inputTokens  usage.input_tokens
 * @param outputTokens usage.output_tokens
 * @param elapsedMs    HTTP 호출 소요 시간(ms)
 * @param stopReason   stop_reason (end_turn, max_tokens 등. 없으면 null)
 */
public record LlmResult(String text, int inputTokens, int outputTokens, long elapsedMs, String stopReason) {

    public static final String STOP_MAX_TOKENS = "max_tokens";

    /** max_tokens에 걸려 응답이 잘렸는지. 잘린 응답은 파싱 실패와 동일하게 재시도 대상이다. */
    public boolean truncated() {
        return STOP_MAX_TOKENS.equals(stopReason);
    }
}
