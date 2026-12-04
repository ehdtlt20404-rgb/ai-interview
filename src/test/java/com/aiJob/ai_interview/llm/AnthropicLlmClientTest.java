package com.aiJob.ai_interview.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.net.SocketTimeoutException;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.exception.LlmException;

import tools.jackson.databind.json.JsonMapper;

/** 실제 API를 호출하지 않고 MockRestServiceServer로 응답을 흉내낸다. */
@ExtendWith(OutputCaptureExtension.class)
class AnthropicLlmClientTest {

    private static final String DUMMY_KEY = "test-dummy-api-key";
    private static final String URL = "https://api.anthropic.com/v1/messages";

    private MockRestServiceServer server;
    private AnthropicLlmClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        LlmProperties props = new LlmProperties(DUMMY_KEY, "quick-m", "eval-m",
                new LlmProperties.OpTokens(3000, 800, 6000), new LlmProperties.OpTokens(4500, 1200, 9000));
        client = new AnthropicLlmClient(props, builder, JsonMapper.builder().build());
    }

    @Test
    void call_success_returnsTextAndUsage_andLogs(CapturedOutput output) {
        server.expect(requestTo(URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("x-api-key", DUMMY_KEY))
                .andExpect(header("anthropic-version", "2023-06-01"))
                .andExpect(header("Content-Type", MediaType.APPLICATION_JSON_VALUE))
                .andExpect(jsonPath("$.model").value("quick-m"))
                .andExpect(jsonPath("$.max_tokens").value(2000))
                .andExpect(jsonPath("$.system").value("SYS"))
                .andExpect(jsonPath("$.messages[0].role").value("user"))
                .andExpect(jsonPath("$.messages[0].content").value("USER"))
                .andRespond(withSuccess("""
                        {"content":[{"type":"text","text":"{\\"a\\":"},{"type":"text","text":"1}"}],
                         "usage":{"input_tokens":12,"output_tokens":34}}
                        """, MediaType.APPLICATION_JSON));

        LlmResult result = client.call("start", "quick-m", 2000, "SYS", "USER");

        assertThat(result.text()).isEqualTo("{\"a\":1}");
        assertThat(result.inputTokens()).isEqualTo(12);
        assertThat(result.outputTokens()).isEqualTo(34);
        assertThat(output.getOut()).containsPattern(
                "\\[LLM] op=start model=quick-m inTok=12 outTok=34 ms=\\d+ retry=0 maxTok=2000 ok=true");
        server.verify();
    }

    @Test
    void call_retryFlag_isLogged(CapturedOutput output) {
        server.expect(requestTo(URL)).andRespond(withSuccess(
                "{\"content\":[{\"type\":\"text\",\"text\":\"x\"}],\"usage\":{\"input_tokens\":1,\"output_tokens\":2}}",
                MediaType.APPLICATION_JSON));

        client.call("finish", "eval-m", 4000, "S", "U", 1);

        assertThat(output.getOut()).containsPattern("\\[LLM] op=finish model=eval-m .* retry=1 maxTok=4000 ok=true");
    }

    @Test
    void call_stopReasonMaxTokens_flaggedTruncated(CapturedOutput output) {
        server.expect(requestTo(URL))
                .andExpect(jsonPath("$.max_tokens").value(4000))
                .andRespond(withSuccess("""
                        {"content":[{"type":"text","text":"{\\"total\\": 7"}],
                         "stop_reason":"max_tokens",
                         "usage":{"input_tokens":100,"output_tokens":4000}}
                        """, MediaType.APPLICATION_JSON));

        LlmResult result = client.call("finish", "eval-m", 4000, "S", "U");

        assertThat(result.stopReason()).isEqualTo("max_tokens");
        assertThat(result.truncated()).isTrue();
        assertThat(output.getOut()).containsPattern(
                "\\[LLM] op=finish model=eval-m inTok=100 outTok=4000 ms=\\d+ retry=0 maxTok=4000 ok=true truncated=true");
    }

    @Test
    void call_stopReasonEndTurn_notTruncated(CapturedOutput output) {
        server.expect(requestTo(URL)).andRespond(withSuccess(
                "{\"content\":[{\"type\":\"text\",\"text\":\"{}\"}],\"stop_reason\":\"end_turn\",\"usage\":{\"input_tokens\":1,\"output_tokens\":1}}",
                MediaType.APPLICATION_JSON));

        LlmResult result = client.call("start", "quick-m", 2000, "S", "U");

        assertThat(result.truncated()).isFalse();
        assertThat(output.getOut()).doesNotContain("truncated");
    }

    @Test
    void call_status429_throwsRateLimited(CapturedOutput output) {
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        assertThatThrownBy(() -> client.call("answer", "quick-m", 2000, "S", "U"))
                .isInstanceOf(LlmException.class)
                .extracting(e -> ((LlmException) e).getType())
                .isEqualTo(LlmException.Type.LLM_RATE_LIMITED);
        assertThat(output.getOut()).containsPattern(
                "\\[LLM] op=answer model=quick-m inTok=0 outTok=0 ms=\\d+ retry=0 maxTok=2000 ok=false");
    }

    @Test
    void call_status500_throwsApiError_withoutLeakingSecrets() {
        server.expect(requestTo(URL)).andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"error\":{\"message\":\"SECRET_RAW_BODY\"}}"));

        assertThatThrownBy(() -> client.call("start", "quick-m", 2000, "S", "U"))
                .isInstanceOf(LlmException.class)
                .satisfies(e -> {
                    assertThat(((LlmException) e).getType()).isEqualTo(LlmException.Type.LLM_API_ERROR);
                    assertThat(e.getMessage()).doesNotContain(DUMMY_KEY).doesNotContain("SECRET_RAW_BODY");
                });
    }

    @Test
    void call_timeout_throwsApiError() {
        server.expect(requestTo(URL)).andRespond(withException(new SocketTimeoutException("read timed out")));

        assertThatThrownBy(() -> client.call("start", "quick-m", 2000, "S", "U"))
                .isInstanceOf(LlmException.class)
                .extracting(e -> ((LlmException) e).getType())
                .isEqualTo(LlmException.Type.LLM_API_ERROR);
    }

    @Test
    void call_malformedResponse_throwsApiError() {
        server.expect(requestTo(URL)).andRespond(withSuccess("not json", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> client.call("start", "quick-m", 2000, "S", "U"))
                .isInstanceOf(LlmException.class)
                .extracting(e -> ((LlmException) e).getType())
                .isEqualTo(LlmException.Type.LLM_API_ERROR);
    }
}
