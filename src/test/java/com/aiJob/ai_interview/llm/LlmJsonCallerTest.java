package com.aiJob.ai_interview.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.aiJob.ai_interview.exception.LlmException;

@ExtendWith(MockitoExtension.class)
class LlmJsonCallerTest {

    record Sample(String name, int score) {
    }

    private static final String VALID = "{\"name\":\"kim\",\"score\":7}";
    private static final String BROKEN = "죄송합니다, JSON을 만들 수 없습니다.";

    @Mock
    private LlmClient client;

    private LlmJsonCaller caller;

    @BeforeEach
    void setUp() {
        caller = new LlmJsonCaller(client, new LlmJsonParser());
    }

    private static LlmResult result(String text) {
        return new LlmResult(text, 10, 20, 5);
    }

    @Test
    void callForJson_firstSuccess_noRetry() {
        when(client.call("start", "m", "SYS", "USER", 0)).thenReturn(result(VALID));

        Sample s = caller.callForJson("start", "m", "SYS", "USER", Sample.class);

        assertThat(s).isEqualTo(new Sample("kim", 7));
        verify(client, times(1)).call(anyString(), anyString(), anyString(), anyString(), anyInt());
    }

    @Test
    void callForJson_brokenThenValid_retriesOnce() {
        when(client.call("start", "m", "SYS", "USER", 0)).thenReturn(result(BROKEN));
        when(client.call("start", "m", "SYS", "USER" + LlmJsonCaller.RETRY_SUFFIX, 1)).thenReturn(result(VALID));

        Sample s = caller.callForJson("start", "m", "SYS", "USER", Sample.class);

        assertThat(s).isEqualTo(new Sample("kim", 7));
        verify(client, times(2)).call(anyString(), anyString(), anyString(), anyString(), anyInt());
        verify(client).call(eq("start"), eq("m"), eq("SYS"), eq("USER\n\n반드시 JSON만 출력하라."), eq(1));
    }

    @Test
    void callForJson_brokenTwice_throwsParseError() {
        when(client.call(anyString(), anyString(), anyString(), anyString(), anyInt())).thenReturn(result(BROKEN));

        assertThatThrownBy(() -> caller.callForJson("finish", "m", "SYS", "USER", Sample.class))
                .isInstanceOf(LlmException.class)
                .satisfies(e -> {
                    assertThat(((LlmException) e).getType()).isEqualTo(LlmException.Type.LLM_PARSE_ERROR);
                    assertThat(e.getMessage()).doesNotContain(BROKEN);
                });
        verify(client, times(2)).call(anyString(), anyString(), anyString(), anyString(), anyInt());
    }

    @Test
    void callForJson_validatorFails_retriesOnce() {
        when(client.call("finish", "m", "SYS", "USER", 0)).thenReturn(result("{\"name\":\"kim\",\"score\":-1}"));
        when(client.call("finish", "m", "SYS", "USER" + LlmJsonCaller.RETRY_SUFFIX, 1)).thenReturn(result(VALID));
        LlmJsonCaller.Validator<Sample> nonNegative = s -> s.score() < 0 ? "score < 0" : null;

        Sample s = caller.callForJson("finish", "m", "SYS", "USER", Sample.class, nonNegative);

        assertThat(s.score()).isEqualTo(7);
        verify(client, times(2)).call(anyString(), anyString(), anyString(), anyString(), anyInt());
    }

    @Test
    void callForJson_apiError_noRetry() {
        LlmException apiError = new LlmException(LlmException.Type.LLM_API_ERROR, "api");
        when(client.call(anyString(), anyString(), anyString(), anyString(), anyInt())).thenThrow(apiError);

        assertThatThrownBy(() -> caller.callForJson("start", "m", "SYS", "USER", Sample.class))
                .isSameAs(apiError);
        verify(client, times(1)).call(anyString(), anyString(), anyString(), anyString(), anyInt());
    }

    @Test
    void callForJson_rateLimited_noRetry() {
        LlmException rateLimited = new LlmException(LlmException.Type.LLM_RATE_LIMITED, "429");
        when(client.call(anyString(), anyString(), anyString(), anyString(), anyInt())).thenThrow(rateLimited);

        assertThatThrownBy(() -> caller.callForJson("start", "m", "SYS", "USER", Sample.class))
                .isSameAs(rateLimited);
        verify(client, times(1)).call(anyString(), anyString(), anyString(), anyString(), anyInt());
    }
}
