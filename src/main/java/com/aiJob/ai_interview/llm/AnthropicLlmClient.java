package com.aiJob.ai_interview.llm;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.exception.LlmException;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Anthropic Messages API를 RestClient로 직접 호출한다.
 * 모든 호출(성공/실패)마다 [LLM] 로그 1줄을 남긴다.
 */
@Component
public class AnthropicLlmClient implements LlmClient {

    private static final Logger log = LoggerFactory.getLogger(AnthropicLlmClient.class);

    static final String BASE_URL = "https://api.anthropic.com";
    static final String MESSAGES_PATH = "/v1/messages";
    static final String ANTHROPIC_VERSION = "2023-06-01";
    static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    static final Duration READ_TIMEOUT = Duration.ofSeconds(60);

    private final RestClient restClient;
    private final JsonMapper jsonMapper;

    @Autowired
    public AnthropicLlmClient(LlmProperties properties, JsonMapper jsonMapper) {
        this(properties, defaultRestClientBuilder(), jsonMapper);
    }

    /** 테스트에서 MockRestServiceServer를 붙인 builder를 넘기기 위한 생성자. */
    AnthropicLlmClient(LlmProperties properties, RestClient.Builder builder, JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
        this.restClient = builder
                .baseUrl(BASE_URL)
                .defaultHeader("x-api-key", properties.apiKey())
                .defaultHeader("anthropic-version", ANTHROPIC_VERSION)
                .build();
    }

    static RestClient.Builder defaultRestClientBuilder() {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(READ_TIMEOUT);
        return RestClient.builder().requestFactory(factory);
    }

    @Override
    public LlmResult call(String op, String model, int maxTokens, String system, String user, int retry) {
        long startNs = System.nanoTime();
        try {
            LlmResult result = doCall(model, maxTokens, system, user, startNs);
            logCall(op, model, result.inputTokens(), result.outputTokens(), result.elapsedMs(), retry, maxTokens, true,
                    result.truncated());
            return result;
        } catch (LlmException e) {
            logCall(op, model, 0, 0, elapsedMs(startNs), retry, maxTokens, false, false);
            throw e;
        }
    }

    private LlmResult doCall(String model, int maxTokens, String system, String user, long startNs) {
        Map<String, Object> body = Map.of(
                "model", model,
                "max_tokens", maxTokens,
                "system", system,
                "messages", List.of(Map.of("role", "user", "content", user)));

        String responseBody;
        try {
            responseBody = restClient.post()
                    .uri(MESSAGES_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(jsonMapper.writeValueAsString(body))
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException e) {
            int status = e.getStatusCode().value();
            log.debug("[LLM] API error status={}", status);
            if (status == HttpStatus.TOO_MANY_REQUESTS.value()) {
                throw new LlmException(LlmException.Type.LLM_RATE_LIMITED, "LLM API 요청 한도를 초과했습니다", e);
            }
            throw new LlmException(LlmException.Type.LLM_API_ERROR, "LLM API 호출에 실패했습니다 (status=" + status + ")", e);
        } catch (ResourceAccessException e) {
            log.debug("[LLM] API I/O error: {}", e.getClass().getSimpleName());
            throw new LlmException(LlmException.Type.LLM_API_ERROR, "LLM API 연결 실패 또는 타임아웃", e);
        } catch (RestClientException e) {
            log.debug("[LLM] API client error: {}", e.getClass().getSimpleName());
            throw new LlmException(LlmException.Type.LLM_API_ERROR, "LLM API 호출에 실패했습니다", e);
        }
        long ms = elapsedMs(startNs);
        return toResult(responseBody, ms);
    }

    private LlmResult toResult(String responseBody, long ms) {
        JsonNode root;
        try {
            root = jsonMapper.readTree(responseBody == null ? "" : responseBody);
        } catch (JacksonException e) {
            throw new LlmException(LlmException.Type.LLM_API_ERROR, "LLM API 응답 형식이 올바르지 않습니다", e);
        }
        if (root == null || !root.path("content").isArray()) {
            throw new LlmException(LlmException.Type.LLM_API_ERROR, "LLM API 응답 형식이 올바르지 않습니다");
        }
        StringBuilder text = new StringBuilder();
        for (JsonNode block : root.path("content")) {
            if ("text".equals(block.path("type").asString(""))) {
                text.append(block.path("text").asString(""));
            }
        }
        JsonNode usage = root.path("usage");
        JsonNode stop = root.path("stop_reason");
        return new LlmResult(
                text.toString(),
                usage.path("input_tokens").asInt(0),
                usage.path("output_tokens").asInt(0),
                ms,
                stop.isString() ? stop.asString() : null);
    }

    private static long elapsedMs(long startNs) {
        return (System.nanoTime() - startNs) / 1_000_000;
    }

    private static void logCall(String op, String model, int inTok, int outTok, long ms, int retry, int maxTok,
                                boolean ok, boolean truncated) {
        if (truncated) {
            log.info("[LLM] op={} model={} inTok={} outTok={} ms={} retry={} maxTok={} ok={} truncated=true",
                    op, model, inTok, outTok, ms, retry, maxTok, ok);
        } else {
            log.info("[LLM] op={} model={} inTok={} outTok={} ms={} retry={} maxTok={} ok={}",
                    op, model, inTok, outTok, ms, retry, maxTok, ok);
        }
    }
}
