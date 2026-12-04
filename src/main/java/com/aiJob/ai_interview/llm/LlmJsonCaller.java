package com.aiJob.ai_interview.llm;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.aiJob.ai_interview.exception.LlmException;

/**
 * LLM 호출 → JSON 파싱 → 검증. 실패 시 정확히 1회 재시도한다.
 * <ul>
 *   <li>max_tokens로 잘림: 같은 프롬프트, max_tokens를 1.5배(상한 maxTokensCap)로 올려 재시도</li>
 *   <li>파싱/검증 실패(잘리지 않음): 같은 max_tokens, user 끝에 "JSON만 출력" 문구를 붙여 재시도</li>
 * </ul>
 * API 오류/429는 재시도하지 않고 그대로 전파한다.
 */
@Component
public class LlmJsonCaller {

    private static final Logger log = LoggerFactory.getLogger(LlmJsonCaller.class);

    static final String RETRY_SUFFIX = "\n\n반드시 JSON만 출력하라.";
    static final int TRUNC_HEAD_CHARS = 300;
    static final int TRUNC_TAIL_CHARS = 200;

    /** DTO별 추가 검증. 실패 사유를 담은 문자열을 반환하고, 통과면 null. */
    @FunctionalInterface
    public interface Validator<T> {
        String validate(T value);

        static <T> Validator<T> alwaysValid() {
            return value -> null;
        }
    }

    /** max_tokens에서 잘린 응답. 재시도 시 한도를 올리기 위해 일반 파싱 실패와 구분한다. */
    static final class TruncatedException extends LlmJsonParseException {
        TruncatedException(int maxTokens) {
            super("응답이 max_tokens(" + maxTokens + ")에서 잘림");
        }
    }

    private final LlmClient client;
    private final LlmJsonParser parser;

    public LlmJsonCaller(LlmClient client, LlmJsonParser parser) {
        this.client = client;
        this.parser = parser;
    }

    public <T> T callForJson(String op, String model, int maxTokens, int maxTokensCap, String system, String user,
                             Class<T> type) {
        return callForJson(op, model, maxTokens, maxTokensCap, system, user, type, Validator.alwaysValid());
    }

    public <T> T callForJson(String op, String model, int maxTokens, int maxTokensCap, String system, String user,
                             Class<T> type, Validator<T> validator) {
        Validator<T> v = validator != null ? validator : Validator.alwaysValid();
        int retryMaxTokens;
        String retryUser;
        try {
            return attempt(op, model, maxTokens, system, user, type, v, 0);
        } catch (TruncatedException first) {
            retryMaxTokens = increasedMaxTokens(maxTokens, maxTokensCap);
            retryUser = user;
            log.warn("[LLM] op={} truncated at maxTok={}, retrying once with maxTok={}", op, maxTokens, retryMaxTokens);
        } catch (LlmJsonParseException first) {
            retryMaxTokens = maxTokens;
            retryUser = user + RETRY_SUFFIX;
            log.warn("[LLM] op={} parse/validation failed, retrying once: {}", op, first.getMessage());
        }
        try {
            return attempt(op, model, retryMaxTokens, system, retryUser, type, v, 1);
        } catch (LlmJsonParseException second) {
            log.warn("[LLM] op={} parse/validation failed after retry: {}", op, second.getMessage());
            throw new LlmException(LlmException.Type.LLM_PARSE_ERROR, "LLM 응답을 해석하지 못했습니다", second);
        }
    }

    /** 잘림 재시도 한도 = min(ceil(maxTokens × 1.5), cap). cap이 maxTokens보다 작게 들어와도 maxTokens 미만으로는 내리지 않는다. */
    static int increasedMaxTokens(int maxTokens, int maxTokensCap) {
        int increased = maxTokens + (maxTokens + 1) / 2;
        return Math.max(maxTokens, Math.min(increased, maxTokensCap));
    }

    private <T> T attempt(String op, String model, int maxTokens, String system, String user,
                          Class<T> type, Validator<T> validator, int retry) {
        LlmResult result = client.call(op, model, maxTokens, system, user, retry);
        if (result.truncated()) {
            logTruncated(op, result.text());
            throw new TruncatedException(maxTokens);
        }
        T value = parser.parse(result.text(), type);
        String reason = validator.validate(value);
        if (reason != null) {
            throw new LlmJsonParseException("검증 실패: " + reason);
        }
        return value;
    }

    /** 잘림 원인 확인용: 원문 앞 300자 / 뒤 200자만 1줄로 남긴다 (전체 원문은 남기지 않음). */
    private static void logTruncated(String op, String text) {
        String t = text == null ? "" : text;
        String head = t.substring(0, Math.min(TRUNC_HEAD_CHARS, t.length()));
        // head와 겹치는 부분은 tail에 다시 찍지 않는다
        String tail = t.substring(Math.max(head.length(), t.length() - TRUNC_TAIL_CHARS));
        log.warn("[LLM-TRUNC] op={} len={} head=\"{}\" tail=\"{}\"", op, t.length(), oneLine(head), oneLine(tail));
    }

    static String oneLine(String s) {
        return s.replace("\\", "\\\\").replace("\r", "\\r").replace("\n", "\\n").replace("\t", "\\t")
                .replace("\"", "\\\"");
    }
}
