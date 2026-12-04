package com.aiJob.ai_interview.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class LlmJsonParserTest {

    record Sample(String name, int score) {
    }

    private final LlmJsonParser parser = new LlmJsonParser();

    @Test
    void parse_validJson_success() {
        Sample s = parser.parse("{\"name\":\"kim\",\"score\":7}", Sample.class);
        assertThat(s).isEqualTo(new Sample("kim", 7));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "```json\n{\"name\":\"kim\",\"score\":7}\n```",
            "```\n{\"name\":\"kim\",\"score\":7}\n```",
            "결과입니다.\n```json\n{\"name\":\"kim\",\"score\":7}\n```\n끝."
    })
    void parse_jsonWrappedInCodeFence_success(String raw) {
        assertThat(parser.parse(raw, Sample.class)).isEqualTo(new Sample("kim", 7));
    }

    @Test
    void parse_textBeforeAndAfterJson_success() {
        String raw = "네, 평가 결과는 다음과 같습니다:\n{\"name\":\"kim\",\"score\":7}\n도움이 되었길 바랍니다.";
        assertThat(parser.parse(raw, Sample.class)).isEqualTo(new Sample("kim", 7));
    }

    @Test
    void parse_jsonArray_success() {
        String raw = "목록: [{\"name\":\"a\",\"score\":1},{\"name\":\"b\",\"score\":2}] 입니다";
        Sample[] arr = parser.parse(raw, Sample[].class);
        assertThat(arr).containsExactly(new Sample("a", 1), new Sample("b", 2));
    }

    @Test
    void parse_unknownField_ignored() {
        Sample s = parser.parse("{\"name\":\"kim\",\"score\":7,\"extra\":{\"x\":1}}", Sample.class);
        assertThat(s).isEqualTo(new Sample("kim", 7));
    }

    @Test
    void parse_brokenJson_throws() {
        String raw = "{\"name\":\"kim\",\"score\": }" + "x".repeat(500);
        assertThatThrownBy(() -> parser.parse(raw, Sample.class))
                .isInstanceOf(LlmJsonParseException.class)
                .satisfies(e -> assertThat(e.getMessage().length())
                        .as("원문 전체가 아니라 앞 200자까지만 포함")
                        .isLessThan(raw.length()));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "   ", "\n\t"})
    void parse_blank_throws(String raw) {
        assertThatThrownBy(() -> parser.parse(raw, Sample.class))
                .isInstanceOf(LlmJsonParseException.class);
    }
}
