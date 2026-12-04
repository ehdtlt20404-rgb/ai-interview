package com.aiJob.ai_interview.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.Level;
import com.aiJob.ai_interview.dto.LlmQuestion;
import com.aiJob.ai_interview.dto.LlmStartResult;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.StartResponse;
import com.aiJob.ai_interview.llm.LlmJsonCaller;
import com.aiJob.ai_interview.llm.PromptFactory;

@ExtendWith(MockitoExtension.class)
class InterviewServiceTest {

    @Mock
    private LlmJsonCaller llmJsonCaller;

    private InterviewService service;

    @BeforeEach
    void setUp() {
        LlmProperties props = new LlmProperties("dummy", "quick-m", "eval-m", 2000);
        service = new InterviewService(llmJsonCaller, new PromptFactory(), props);
    }

    private static InterviewContext ctx(int count) {
        return new InterviewContext("백엔드", Career.NEW, InterviewType.MIX, Level.NORMAL, count, null);
    }

    private static LlmStartResult questions(int n, String category) {
        return new LlmStartResult(IntStream.rangeClosed(1, n)
                .mapToObj(i -> new LlmQuestion(category, "질문" + i, "의도" + i))
                .toList());
    }

    @SuppressWarnings("unchecked")
    private void llmReturns(LlmStartResult result) {
        when(llmJsonCaller.callForJson(eq("start"), eq("quick-m"), anyString(), anyString(),
                eq(LlmStartResult.class), any(LlmJsonCaller.Validator.class))).thenReturn(result);
    }

    @Test
    void start_assignsServerIds_q1ToQn() {
        llmReturns(new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", "a"),
                new LlmQuestion("인성", "B", "b"),
                new LlmQuestion("경험", "C", "c"))));

        StartResponse res = service.start(ctx(3));

        assertThat(res.questions()).extracting(Question::id).containsExactly("q1", "q2", "q3");
        assertThat(res.questions()).extracting(Question::question).containsExactly("A", "B", "C");
    }

    @Test
    void start_moreQuestionsThanCount_trimmed() {
        llmReturns(questions(7, "기술"));

        StartResponse res = service.start(ctx(5));

        assertThat(res.questions()).hasSize(5);
        assertThat(res.questions()).extracting(Question::question)
                .containsExactly("질문1", "질문2", "질문3", "질문4", "질문5");
    }

    @Test
    void start_unknownCategory_replacedWithEtc() {
        llmReturns(new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", "a"),
                new LlmQuestion("Technical", "B", "b"),
                new LlmQuestion(null, "C", "c"))));

        StartResponse res = service.start(ctx(3));

        assertThat(res.questions()).extracting(Question::category).containsExactly("기술", "기타", "기타");
    }

    @Test
    void start_validatorRejectsFewerQuestions() {
        LlmJsonCaller.Validator<LlmStartResult> validator = InterviewService.startValidator(5);

        assertThat(validator.validate(questions(4, "기술"))).isNotNull();
        assertThat(validator.validate(new LlmStartResult(null))).isNotNull();
        assertThat(validator.validate(new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", ""), new LlmQuestion("기술", " ", ""),
                new LlmQuestion("기술", "C", ""), new LlmQuestion("기술", "D", ""),
                new LlmQuestion("기술", "E", ""))))).as("빈 질문 포함").isNotNull();
        assertThat(validator.validate(questions(5, "기술"))).isNull();
        assertThat(validator.validate(questions(6, "기술"))).isNull();
    }
}
