package com.aiJob.ai_interview.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class LlmPropertiesTest {

    private static final String[] VALID_TOKENS = {
            "interview.llm.max-tokens.start=300",
            "interview.llm.max-tokens.answer=80",
            "interview.llm.max-tokens.finish=600",
            "interview.llm.max-tokens-cap.start=450",
            "interview.llm.max-tokens-cap.answer=120",
            "interview.llm.max-tokens-cap.finish=900"};

    @Autowired
    private LlmProperties properties;

    @Test
    void properties_bindsAllFields() {
        assertThat(properties.apiKey()).isEqualTo("test-dummy-api-key");
        assertThat(properties.quickModel()).isEqualTo("test-quick-model");
        assertThat(properties.evalModel()).isEqualTo("test-eval-model");
    }

    @Test
    void properties_bindsPerOpMaxTokens() {
        assertThat(properties.maxTokens()).isEqualTo(new LlmProperties.OpTokens(300, 80, 600));
        assertThat(properties.maxTokensCap()).isEqualTo(new LlmProperties.OpTokens(450, 120, 900));
    }

    @Test
    void properties_toStringMasksApiKey() {
        assertThat(properties.toString()).doesNotContain("test-dummy-api-key").contains("apiKey=****");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "${ANTHROPIC_API_KEY_UNRESOLVED_FOR_TEST}"})
    void properties_missingApiKey_failsOnStartup(String apiKey) {
        runner()
                .withPropertyValues("interview.llm.api-key=" + apiKey)
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure())
                            .rootCause()
                            .isInstanceOf(IllegalStateException.class)
                            .hasMessage("ANTHROPIC_API_KEY 환경변수가 설정되지 않았습니다");
                });
    }

    @Test
    void properties_missingMaxTokens_failsOnStartup() {
        new ApplicationContextRunner()
                .withUserConfiguration(PropsConfig.class)
                .withPropertyValues("interview.llm.api-key=k", "interview.llm.quick-model=q", "interview.llm.eval-model=e")
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void properties_capBelowMaxTokens_failsOnStartup() {
        runner()
                .withPropertyValues("interview.llm.api-key=k", "interview.llm.max-tokens-cap.finish=500")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure())
                            .rootCause()
                            .isInstanceOf(IllegalStateException.class)
                            .hasMessageContaining("max-tokens-cap");
                });
    }

    private static ApplicationContextRunner runner() {
        return new ApplicationContextRunner()
                .withUserConfiguration(PropsConfig.class)
                .withPropertyValues("interview.llm.quick-model=q", "interview.llm.eval-model=e")
                .withPropertyValues(VALID_TOKENS);
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(LlmProperties.class)
    static class PropsConfig {
    }
}
