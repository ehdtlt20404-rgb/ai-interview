package com.aiJob.ai_interview.llm;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * LLM 응답 텍스트 → DTO 변환만 담당하는 순수 파서. LLM 호출/재시도는 하지 않는다.
 */
@Component
public class LlmJsonParser {

    static final int SNIPPET_LENGTH = 200;

    /** ```json ... ``` 또는 ``` ... ``` 펜스 안쪽 */
    private static final Pattern CODE_FENCE = Pattern.compile("```[a-zA-Z]*\\s*(.*?)```", Pattern.DOTALL);

    private final JsonMapper mapper = JsonMapper.builder()
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    public <T> T parse(String raw, Class<T> type) {
        if (raw == null || raw.isBlank()) {
            throw new LlmJsonParseException("LLM 응답이 비어 있습니다");
        }
        String json = extractJson(stripCodeFence(raw), raw);
        try {
            T value = mapper.readValue(json, type);
            if (value == null) {
                throw new LlmJsonParseException("LLM 응답 JSON이 null입니다: " + snippet(raw));
            }
            return value;
        } catch (JacksonException e) {
            throw new LlmJsonParseException(
                    "LLM 응답 JSON 변환 실패 (" + type.getSimpleName() + "): " + snippet(raw), e);
        }
    }

    static String stripCodeFence(String text) {
        Matcher m = CODE_FENCE.matcher(text);
        return m.find() ? m.group(1) : text;
    }

    /** 먼저 나오는 '{' 또는 '[' 부터, 그에 대응하는 마지막 '}' 또는 ']' 까지. */
    static String extractJson(String text, String raw) {
        int obj = text.indexOf('{');
        int arr = text.indexOf('[');
        int start;
        char close;
        if (obj < 0 && arr < 0) {
            throw new LlmJsonParseException("LLM 응답에 JSON이 없습니다: " + snippet(raw));
        } else if (arr < 0 || (obj >= 0 && obj < arr)) {
            start = obj;
            close = '}';
        } else {
            start = arr;
            close = ']';
        }
        int end = text.lastIndexOf(close);
        if (end < start) {
            throw new LlmJsonParseException("LLM 응답 JSON이 닫히지 않았습니다: " + snippet(raw));
        }
        return text.substring(start, end + 1);
    }

    static String snippet(String raw) {
        String oneLine = raw.replaceAll("\\s+", " ").strip();
        return oneLine.length() <= SNIPPET_LENGTH ? oneLine : oneLine.substring(0, SNIPPET_LENGTH) + "...";
    }
}
