package com.aiJob.ai_interview.llm;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.aiJob.ai_interview.exception.LlmException;

/**
 * LLM 호출 → JSON 파싱 → 검증. 파싱/검증 실패(또는 max_tokens로 잘림) 시 정확히 1회 재시도한다.
 * API 오류/429는 재시도하지 않고 그대로 전파한다.
 */
@Component
public class LlmJsonCaller {

    private static final Logger log = LoggerFactory.getLogger(LlmJsonCaller.class);

    static final String RETRY_SUFFIX = "\n\n반드시 JSON만 출력하라.";

    /** DTO별 추가 검증. 실패 사유를 담은 문자열을 반환하고, 통과면 null. */
    @FunctionalInterface
    public interface Validator<T> {
        String validate(T value);

        static <T> Validator<T> alwaysValid() {
            return value -> null;
        }
    }

    private final LlmClient client;
    private final LlmJsonParser parser;

    public LlmJsonCaller(LlmClient client, LlmJsonParser parser) {
        this.client = client;
        this.parser = parser;
    }

    public <T> T callForJson(String op, String model, int maxTokens, String system, String user, Class<T> type) {
        return callForJson(op, model, maxTokens, system, user, type, Validator.alwaysValid());
    }

    public <T> T callForJson(String op, String model, int maxTokens, String system, String user,
                             Class<T> type, Validator<T> validator) {
        Validator<T> v = validator != null ? validator : Validator.alwaysValid();
        try {
            return attempt(op, model, maxTokens, system, user, type, v, 0);
        } catch (LlmJsonParseException first) {
            log.warn("[LLM] op={} parse/validation failed, retrying once: {}", op, first.getMessage());
        }
        try {
            return attempt(op, model, maxTokens, system, user + RETRY_SUFFIX, type, v, 1);
        } catch (LlmJsonParseException second) {
            log.warn("[LLM] op={} parse/validation failed after retry: {}", op, second.getMessage());
            throw new LlmException(LlmException.Type.LLM_PARSE_ERROR, "LLM 응답을 해석하지 못했습니다", second);
        }
    }

    private <T> T attempt(String op, String model, int maxTokens, String system, String user,
                          Class<T> type, Validator<T> validator, int retry) {
        LlmResult result = client.call(op, model, maxTokens, system, user, retry);
        if (result.truncated()) {
            throw new LlmJsonParseException("응답이 max_tokens(" + maxTokens + ")에서 잘림");
        }
        T value = parser.parse(result.text(), type);
        String reason = validator.validate(value);
        if (reason != null) {
            throw new LlmJsonParseException("검증 실패: " + reason);
        }
        return value;
    }
}
