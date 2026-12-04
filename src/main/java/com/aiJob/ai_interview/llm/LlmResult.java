package com.aiJob.ai_interview.llm;

/**
 * LLM 호출 1회의 결과.
 *
 * @param text         응답 content 중 text 블록을 이어붙인 원문
 * @param inputTokens  usage.input_tokens
 * @param outputTokens usage.output_tokens
 * @param elapsedMs    HTTP 호출 소요 시간(ms)
 */
public record LlmResult(String text, int inputTokens, int outputTokens, long elapsedMs) {
}
