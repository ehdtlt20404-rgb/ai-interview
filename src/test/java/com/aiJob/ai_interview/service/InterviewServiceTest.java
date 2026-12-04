package com.aiJob.ai_interview.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.Arrays;
import java.util.List;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.aiJob.ai_interview.config.InterviewProperties;
import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.AnswerRequest;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.FollowUpResponse;
import com.aiJob.ai_interview.dto.LlmFollowUpResult;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.ItemEvaluation;
import com.aiJob.ai_interview.dto.Level;
import com.aiJob.ai_interview.dto.LlmFinishResult;
import com.aiJob.ai_interview.dto.LlmQuestion;
import com.aiJob.ai_interview.dto.LlmStartResult;
import com.aiJob.ai_interview.dto.QaItem;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.StartResponse;
import com.aiJob.ai_interview.llm.LlmJsonCaller;
import com.aiJob.ai_interview.llm.PromptFactory;

@ExtendWith({MockitoExtension.class, OutputCaptureExtension.class})
class InterviewServiceTest {

    @Mock
    private LlmJsonCaller llmJsonCaller;

    private InterviewService service;

    @BeforeEach
    void setUp() {
        LlmProperties llm = new LlmProperties("dummy", "quick-m", "eval-m",
                new LlmProperties.OpTokens(3000, 800, 6000), new LlmProperties.OpTokens(4500, 1200, 9000));
        service = new InterviewService(llmJsonCaller, new PromptFactory(), llm, new InterviewProperties(70));
    }

    private static InterviewContext ctx(int count) {
        return new InterviewContext("백엔드", Career.NEW, InterviewType.MIX, Level.NORMAL, count, null);
    }

    // ===== start =====

    private static LlmStartResult questions(int n, String category) {
        return new LlmStartResult(IntStream.rangeClosed(1, n)
                .mapToObj(i -> new LlmQuestion(category, "질문" + i, "의도" + i))
                .toList());
    }

    @SuppressWarnings("unchecked")
    private void startReturns(LlmStartResult result) {
        when(llmJsonCaller.callForJson(eq("start"), eq("quick-m"), eq(3000), eq(4500), anyString(), anyString(),
                eq(LlmStartResult.class), any(LlmJsonCaller.Validator.class))).thenReturn(result);
    }

    @Test
    void start_assignsServerIds_q1ToQn() {
        startReturns(new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", "a"),
                new LlmQuestion("인성", "B", "b"),
                new LlmQuestion("경험", "C", "c"))));

        StartResponse res = service.start(ctx(3));

        assertThat(res.questions()).extracting(Question::id).containsExactly("q1", "q2", "q3");
        assertThat(res.questions()).extracting(Question::question).containsExactly("A", "B", "C");
    }

    @Test
    void start_moreQuestionsThanCount_trimmed() {
        startReturns(questions(7, "기술"));

        StartResponse res = service.start(ctx(5));

        assertThat(res.questions()).hasSize(5);
        assertThat(res.questions()).extracting(Question::question)
                .containsExactly("질문1", "질문2", "질문3", "질문4", "질문5");
    }

    @Test
    void start_unknownCategory_replacedWithEtc() {
        startReturns(new LlmStartResult(List.of(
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

    // ===== finish =====

    private static List<QaItem> qaList(int n) {
        return IntStream.rangeClosed(1, n)
                .mapToObj(i -> new QaItem("질문" + i, "답변" + i, false, "기술"))
                .toList();
    }

    private static List<ItemEvaluation> items(int... scores) {
        return Arrays.stream(scores).mapToObj(s -> new ItemEvaluation(s, "fb", "better")).toList();
    }

    @SuppressWarnings("unchecked")
    private void finishReturns(LlmFinishResult result) {
        when(llmJsonCaller.callForJson(eq("finish"), eq("eval-m"), eq(6000), eq(9000), anyString(), anyString(),
                eq(LlmFinishResult.class), any(LlmJsonCaller.Validator.class))).thenReturn(result);
    }

    @Test
    void finish_passRecalculatedFromTotal() {
        finishReturns(new LlmFinishResult(50, true, "요약", List.of("s"), List.of("w"), items(5, 5)));

        FinishResponse res = service.finish(ctx(3), qaList(2));

        assertThat(res.total()).isEqualTo(50);
        assertThat(res.pass()).as("LLM이 pass=true를 줘도 total 50이면 불합격").isFalse();
    }

    @Test
    void finish_passTrueWhenTotalAtThreshold() {
        finishReturns(new LlmFinishResult(70, false, "요약", List.of(), List.of(), items(7, 7)));

        FinishResponse res = service.finish(ctx(3), qaList(2));

        assertThat(res.pass()).isTrue();
    }

    @Test
    void finish_scoreOutOfRange_clamped() {
        finishReturns(new LlmFinishResult(60, null, "요약", List.of(), List.of(), items(15, -3, 7)));

        FinishResponse res = service.finish(ctx(3), qaList(3));

        assertThat(res.items()).extracting(ItemEvaluation::score).containsExactly(10, 0, 7);
    }

    @Test
    void finish_totalOutOfRange_clamped() {
        finishReturns(new LlmFinishResult(130, null, "요약", List.of(), List.of(), items(10)));
        assertThat(service.finish(ctx(3), qaList(1)).total()).isEqualTo(100);
    }

    @Test
    void finish_totalNegative_clampedToZero() {
        finishReturns(new LlmFinishResult(-20, true, "요약", List.of(), List.of(), items(0)));
        FinishResponse res = service.finish(ctx(3), qaList(1));
        assertThat(res.total()).isZero();
        assertThat(res.pass()).isFalse();
    }

    @Test
    void finish_nullLists_becomeEmpty() {
        finishReturns(new LlmFinishResult(40, null, null, null, null,
                List.of(new ItemEvaluation(4, null, null))));

        FinishResponse res = service.finish(ctx(3), qaList(1));

        assertThat(res.summary()).isEmpty();
        assertThat(res.strengths()).isNotNull().isEmpty();
        assertThat(res.weaknesses()).isNotNull().isEmpty();
        assertThat(res.items().get(0).feedback()).isEmpty();
        assertThat(res.items().get(0).better()).isEmpty();
    }

    @Test
    void finish_validatorRejectsItemCountMismatch() {
        LlmJsonCaller.Validator<LlmFinishResult> validator = InterviewService.finishValidator(3);

        assertThat(validator.validate(new LlmFinishResult(50, null, "", List.of(), List.of(), items(5, 5))))
                .as("items 2개 vs 문항 3개").isNotNull();
        assertThat(validator.validate(new LlmFinishResult(50, null, "", List.of(), List.of(), items(5, 5, 5, 5))))
                .as("items 4개 vs 문항 3개").isNotNull();
        assertThat(validator.validate(new LlmFinishResult(50, null, "", List.of(), List.of(), null)))
                .as("items null").isNotNull();
        assertThat(validator.validate(new LlmFinishResult(null, null, "", List.of(), List.of(), items(5, 5, 5))))
                .as("total null").isNotNull();
        assertThat(validator.validate(new LlmFinishResult(50, null, "", List.of(), List.of(), items(5, 5, 5))))
                .isNull();
    }

    // ===== answer =====

    private static AnswerRequest answerReq(int count, boolean follow, int followUsed, String answer) {
        InterviewContext c = new InterviewContext("백엔드", Career.Y3_5, InterviewType.TECH, Level.NORMAL, count, null);
        return new AnswerRequest(c, "q2", "트랜잭션 격리 수준을 어떻게 정했나요?", answer, follow, followUsed);
    }

    private static final String NORMAL_ANSWER = "주문 서비스에서 READ COMMITTED를 쓰고, 재고 차감만 비관적 락을 걸었습니다.";

    @SuppressWarnings("unchecked")
    private void answerReturns(LlmFollowUpResult result) {
        when(llmJsonCaller.callForJson(eq("answer"), eq("quick-m"), eq(800), eq(1200), anyString(), anyString(),
                eq(LlmFollowUpResult.class), any(LlmJsonCaller.Validator.class))).thenReturn(result);
    }

    @Test
    void answer_isFollow_skipsWithoutLlmCall(CapturedOutput output) {
        FollowUpResponse res = service.answer(answerReq(5, true, 0, NORMAL_ANSWER));

        assertThat(res.needFollow()).isFalse();
        verifyNoInteractions(llmJsonCaller);
        assertThat(output.getOut()).contains("[FOLLOW] skip reason=IS_FOLLOW qid=q2");
    }

    @Test
    void answer_followLimitReached_skipsWithoutLlmCall(CapturedOutput output) {
        // count=5 → 상한 ceil(5/2)=3
        FollowUpResponse res = service.answer(answerReq(5, false, 3, NORMAL_ANSWER));

        assertThat(res.needFollow()).isFalse();
        verifyNoInteractions(llmJsonCaller);
        assertThat(output.getOut()).contains("[FOLLOW] skip reason=LIMIT qid=q2");
        assertThat(InterviewService.followLimit(5)).isEqualTo(3);
        assertThat(InterviewService.followLimit(4)).isEqualTo(2);
    }

    @Test
    void answer_tooShort_skipsWithoutLlmCall(CapturedOutput output) {
        FollowUpResponse res = service.answer(answerReq(5, false, 0, "  ㅁㄴㅇㄹ  "));

        assertThat(res.needFollow()).isFalse();
        verifyNoInteractions(llmJsonCaller);
        assertThat(output.getOut()).contains("[FOLLOW] skip reason=TOO_SHORT qid=q2");
    }

    @Test
    void answer_evasive_skipsWithoutLlmCall(CapturedOutput output) {
        FollowUpResponse res = service.answer(answerReq(5, false, 0, "그 부분은 잘 모르겠습니다. 공부해 보겠습니다."));

        assertThat(res.needFollow()).isFalse();
        verifyNoInteractions(llmJsonCaller);
        assertThat(output.getOut()).contains("[FOLLOW] skip reason=EVASIVE qid=q2");
    }

    @Test
    void answer_needFollow_assignsIdWithSuffix() {
        answerReturns(new LlmFollowUpResult(true, "  비관적 락의 데드락은 어떻게 막았나요?  ", "동시성 이해"));

        FollowUpResponse res = service.answer(answerReq(5, false, 1, NORMAL_ANSWER));

        assertThat(res.needFollow()).isTrue();
        assertThat(res.id()).isEqualTo("q2-f");
        assertThat(res.question()).isEqualTo("비관적 락의 데드락은 어떻게 막았나요?");
        assertThat(res.intent()).isEqualTo("동시성 이해");
    }

    @Test
    void answer_noFollow_returnsFalse() {
        answerReturns(new LlmFollowUpResult(false, "", ""));

        FollowUpResponse res = service.answer(answerReq(5, false, 0, NORMAL_ANSWER));

        assertThat(res.needFollow()).isFalse();
        assertThat(res.id()).isNull();
        assertThat(res.question()).isNull();
    }

    @Test
    void answer_validatorRejectsBlankFollowQuestion() {
        LlmJsonCaller.Validator<LlmFollowUpResult> validator = InterviewService.followUpValidator();

        assertThat(validator.validate(new LlmFollowUpResult(true, "  ", "i"))).isNotNull();
        assertThat(validator.validate(new LlmFollowUpResult(true, null, "i"))).isNotNull();
        assertThat(validator.validate(new LlmFollowUpResult(null, "q", "i"))).isNotNull();
        assertThat(validator.validate(new LlmFollowUpResult(true, "q", "i"))).isNull();
        assertThat(validator.validate(new LlmFollowUpResult(false, "", ""))).isNull();
    }
}
