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
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import com.aiJob.ai_interview.exception.LlmException;

@ExtendWith({MockitoExtension.class, OutputCaptureExtension.class})
class LlmJsonCallerTest {

    record Sample(String name, int score) {
    }

    private static final int MAX = 2000;
    private static final int CAP = 4000;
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
        return new LlmResult(text, 10, 20, 5, "end_turn");
    }

    private static LlmResult truncated(String text, int maxTokens) {
        return new LlmResult(text, 10, maxTokens, 5, LlmResult.STOP_MAX_TOKENS);
    }

    private void verifyCallCount(int n) {
        verify(client, times(n)).call(anyString(), anyString(), anyInt(), anyString(), anyString(), anyInt());
    }

    @Test
    void callForJson_firstSuccess_noRetry() {
        when(client.call("start", "m", MAX, "SYS", "USER", 0)).thenReturn(result(VALID));

        Sample s = caller.callForJson("start", "m", MAX, CAP, "SYS", "USER", Sample.class);

        assertThat(s).isEqualTo(new Sample("kim", 7));
        verifyCallCount(1);
    }

    @Test
    void callForJson_brokenThenValid_retriesOnce() {
        when(client.call("start", "m", MAX, "SYS", "USER", 0)).thenReturn(result(BROKEN));
        when(client.call("start", "m", MAX, "SYS", "USER" + LlmJsonCaller.RETRY_SUFFIX, 1)).thenReturn(result(VALID));

        Sample s = caller.callForJson("start", "m", MAX, CAP, "SYS", "USER", Sample.class);

        assertThat(s).isEqualTo(new Sample("kim", 7));
        verifyCallCount(2);
        verify(client).call(eq("start"), eq("m"), eq(MAX), eq("SYS"), eq("USER\n\n반드시 JSON만 출력하라."), eq(1));
    }

    @Test
    void callForJson_brokenTwice_throwsParseError() {
        when(client.call(anyString(), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(result(BROKEN));

        assertThatThrownBy(() -> caller.callForJson("finish", "m", MAX, CAP, "SYS", "USER", Sample.class))
                .isInstanceOf(LlmException.class)
                .satisfies(e -> {
                    assertThat(((LlmException) e).getType()).isEqualTo(LlmException.Type.LLM_PARSE_ERROR);
                    assertThat(e.getMessage()).doesNotContain(BROKEN);
                });
        verifyCallCount(2);
    }

    @Test
    void callForJson_validatorFails_retriesOnce() {
        when(client.call("finish", "m", MAX, "SYS", "USER", 0)).thenReturn(result("{\"name\":\"kim\",\"score\":-1}"));
        when(client.call("finish", "m", MAX, "SYS", "USER" + LlmJsonCaller.RETRY_SUFFIX, 1)).thenReturn(result(VALID));
        LlmJsonCaller.Validator<Sample> nonNegative = s -> s.score() < 0 ? "score < 0" : null;

        Sample s = caller.callForJson("finish", "m", MAX, CAP, "SYS", "USER", Sample.class, nonNegative);

        assertThat(s.score()).isEqualTo(7);
        verifyCallCount(2);
    }

    @Test
    void callForJson_truncated_retriesWithIncreasedMaxTokens() {
        // 1차: JSON 자체는 파싱 가능해 보여도 max_tokens로 잘렸으면 신뢰하지 않고, 한도를 1.5배로 올려 재시도
        when(client.call("start", "m", MAX, "SYS", "USER", 0)).thenReturn(truncated(VALID, MAX));
        when(client.call("start", "m", 3000, "SYS", "USER", 1)).thenReturn(result(VALID));

        Sample s = caller.callForJson("start", "m", MAX, CAP, "SYS", "USER", Sample.class);

        assertThat(s).isEqualTo(new Sample("kim", 7));
        verifyCallCount(2);
        // 잘림 재시도는 형식 문제가 아니므로 user 프롬프트를 바꾸지 않는다
        verify(client).call(eq("start"), eq("m"), eq((int) (MAX * 1.5)), eq("SYS"), eq("USER"), eq(1));
    }

    @Test
    void callForJson_truncatedRetryCapped() {
        when(client.call("finish", "m", MAX, "SYS", "USER", 0)).thenReturn(truncated("{\"name\":", MAX));
        when(client.call("finish", "m", 2500, "SYS", "USER", 1)).thenReturn(result(VALID));

        Sample s = caller.callForJson("finish", "m", MAX, 2500, "SYS", "USER", Sample.class);

        assertThat(s).isEqualTo(new Sample("kim", 7));
        verify(client).call(eq("finish"), eq("m"), eq(2500), eq("SYS"), eq("USER"), eq(1));
        verifyCallCount(2);
    }

    @Test
    void callForJson_truncatedTwice_throwsParseError() {
        when(client.call(anyString(), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(truncated("{\"name\":", MAX));

        assertThatThrownBy(() -> caller.callForJson("start", "m", MAX, CAP, "SYS", "USER", Sample.class))
                .isInstanceOf(LlmException.class)
                .extracting(e -> ((LlmException) e).getType())
                .isEqualTo(LlmException.Type.LLM_PARSE_ERROR);
        verifyCallCount(2);
    }

    @Test
    void callForJson_parseFailNotTruncated_retriesWithSameMaxTokens() {
        when(client.call("answer", "m", 800, "SYS", "USER", 0)).thenReturn(result(BROKEN));
        when(client.call("answer", "m", 800, "SYS", "USER" + LlmJsonCaller.RETRY_SUFFIX, 1)).thenReturn(result(VALID));

        Sample s = caller.callForJson("answer", "m", 800, 1200, "SYS", "USER", Sample.class);

        assertThat(s).isEqualTo(new Sample("kim", 7));
        verify(client).call(eq("answer"), eq("m"), eq(800), eq("SYS"), eq("USER" + LlmJsonCaller.RETRY_SUFFIX), eq(1));
        verifyCallCount(2);
    }

    @Test
    void callForJson_truncated_logsHeadAndTailOnly(CapturedOutput output) {
        String text = "H".repeat(300) + "M".repeat(1000) + "T".repeat(199) + "\n";
        when(client.call("start", "m", MAX, "SYS", "USER", 0)).thenReturn(truncated(text, MAX));
        when(client.call("start", "m", 3000, "SYS", "USER", 1)).thenReturn(result(VALID));

        caller.callForJson("start", "m", MAX, CAP, "SYS", "USER", Sample.class);

        String expected = "[LLM-TRUNC] op=start len=1500 head=\"" + "H".repeat(300) + "\" tail=\""
                + "T".repeat(199) + "\\n\"";
        assertThat(output.getOut()).contains(expected).doesNotContain("M".repeat(10));
        assertThat(output.getOut()).contains("WARN");
    }

    @Test
    void increasedMaxTokens_isOneAndHalfTimesWithinCap() {
        assertThat(LlmJsonCaller.increasedMaxTokens(3000, 4500)).isEqualTo(4500);
        assertThat(LlmJsonCaller.increasedMaxTokens(800, 1200)).isEqualTo(1200);
        assertThat(LlmJsonCaller.increasedMaxTokens(6000, 9000)).isEqualTo(9000);
        assertThat(LlmJsonCaller.increasedMaxTokens(801, 10000)).isEqualTo(1202);
        assertThat(LlmJsonCaller.increasedMaxTokens(3000, 3500)).isEqualTo(3500);
        assertThat(LlmJsonCaller.increasedMaxTokens(3000, 100)).isEqualTo(3000);
    }

    @Test
    void callForJson_apiError_noRetry() {
        LlmException apiError = new LlmException(LlmException.Type.LLM_API_ERROR, "api");
        when(client.call(anyString(), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenThrow(apiError);

        assertThatThrownBy(() -> caller.callForJson("start", "m", MAX, CAP, "SYS", "USER", Sample.class))
                .isSameAs(apiError);
        verifyCallCount(1);
    }

    @Test
    void callForJson_rateLimited_noRetry() {
        LlmException rateLimited = new LlmException(LlmException.Type.LLM_RATE_LIMITED, "429");
        when(client.call(anyString(), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenThrow(rateLimited);

        assertThatThrownBy(() -> caller.callForJson("start", "m", MAX, CAP, "SYS", "USER", Sample.class))
                .isSameAs(rateLimited);
        verifyCallCount(1);
    }
}
