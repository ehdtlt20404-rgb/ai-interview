package com.aiJob.ai_interview.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param maxTokens    op별 응답 최대 토큰 (최초 호출 및 파싱 실패 재시도에 사용)
 * @param maxTokensCap op별 max_tokens 잘림 재시도 시 상한 (재시도 한도 = min(maxTokens × 1.5, cap))
 */
@ConfigurationProperties(prefix = "interview.llm")
public record LlmProperties(
        String apiKey,
        String quickModel,
        String evalModel,
        OpTokens maxTokens,
        OpTokens maxTokensCap
) {

    public static final String MISSING_API_KEY_MESSAGE = "ANTHROPIC_API_KEY 환경변수가 설정되지 않았습니다";

    /** op(start / answer / finish)별 토큰 값. */
    public record OpTokens(int start, int answer, int finish) {

        public OpTokens {
            if (start <= 0 || answer <= 0 || finish <= 0) {
                throw new IllegalStateException("토큰 한도는 모두 양수여야 합니다: start=" + start
                        + ", answer=" + answer + ", finish=" + finish);
            }
        }
    }

    public LlmProperties {
        if (apiKey == null || apiKey.isBlank() || apiKey.contains("${")) {
            throw new IllegalStateException(MISSING_API_KEY_MESSAGE);
        }
        if (maxTokens == null || maxTokensCap == null) {
            throw new IllegalStateException("interview.llm.max-tokens / max-tokens-cap 설정이 필요합니다");
        }
        if (maxTokensCap.start() < maxTokens.start() || maxTokensCap.answer() < maxTokens.answer()
                || maxTokensCap.finish() < maxTokens.finish()) {
            throw new IllegalStateException("max-tokens-cap은 max-tokens 이상이어야 합니다");
        }
    }

    @Override
    public String toString() {
        return "LlmProperties[apiKey=****, quickModel=" + quickModel + ", evalModel=" + evalModel
                + ", maxTokens=" + maxTokens + ", maxTokensCap=" + maxTokensCap + "]";
    }
}
