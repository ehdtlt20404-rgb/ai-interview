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

    @Autowired
    private LlmProperties properties;

    @Test
    void properties_bindsAllFields() {
        assertThat(properties.apiKey()).isEqualTo("test-dummy-api-key");
        assertThat(properties.quickModel()).isEqualTo("test-quick-model");
        assertThat(properties.evalModel()).isEqualTo("test-eval-model");
        assertThat(properties.maxTokens()).isEqualTo(512);
        assertThat(properties.evalMaxTokens()).isEqualTo(1024);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "${ANTHROPIC_API_KEY_UNRESOLVED_FOR_TEST}"})
    void properties_missingApiKey_failsOnStartup(String apiKey) {
        new ApplicationContextRunner()
                .withUserConfiguration(PropsConfig.class)
                .withPropertyValues(
                        "interview.llm.api-key=" + apiKey,
                        "interview.llm.quick-model=q",
                        "interview.llm.eval-model=e",
                        "interview.llm.max-tokens=100",
                        "interview.llm.eval-max-tokens=200")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure())
                            .rootCause()
                            .isInstanceOf(IllegalStateException.class)
                            .hasMessage("ANTHROPIC_API_KEY 환경변수가 설정되지 않았습니다");
                });
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(LlmProperties.class)
    static class PropsConfig {
    }
}
