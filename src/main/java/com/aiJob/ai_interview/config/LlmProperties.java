package com.aiJob.ai_interview.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "interview.llm")
public record LlmProperties(
        String apiKey,
        String quickModel,
        String evalModel,
        int maxTokens
) {

    public static final String MISSING_API_KEY_MESSAGE = "ANTHROPIC_API_KEY 환경변수가 설정되지 않았습니다";

    public LlmProperties {
        if (apiKey == null || apiKey.isBlank() || apiKey.contains("${")) {
            throw new IllegalStateException(MISSING_API_KEY_MESSAGE);
        }
    }

    @Override
    public String toString() {
        return "LlmProperties[apiKey=****, quickModel=" + quickModel
                + ", evalModel=" + evalModel + ", maxTokens=" + maxTokens + "]";
    }
}
