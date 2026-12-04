package com.aiJob.ai_interview.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import java.util.Arrays;
import java.util.List;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;

import com.aiJob.ai_interview.catalog.CompanyCatalog;
import com.aiJob.ai_interview.config.InterviewProperties;
import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.ItemEvaluation;
import com.aiJob.ai_interview.dto.LlmFinishResult;
import com.aiJob.ai_interview.dto.LlmAnswerAssessment;
import com.aiJob.ai_interview.dto.LlmQuestion;
import com.aiJob.ai_interview.dto.LlmStartResult;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.llm.LlmJsonCaller;
import com.aiJob.ai_interview.llm.PromptFactory;
import com.aiJob.ai_interview.llm.PromptTemplates;
import com.aiJob.ai_interview.repository.InterviewRepository;
import com.aiJob.ai_interview.service.InterviewService.SkipReason;

/** DB·LLM 없이 검증 가능한 변환/판정 로직 단위 테스트. 흐름은 InterviewApiTest에서 검증. */
class InterviewServiceTest {

    private InterviewService service;

    @BeforeEach
    void setUp() {
        LlmProperties llm = new LlmProperties("dummy", "quick-m", "eval-m",
                new LlmProperties.OpTokens(3000, 800, 6000), new LlmProperties.OpTokens(4500, 1200, 9000));
        service = new InterviewService(mock(LlmJsonCaller.class), new PromptFactory(new PromptTemplates()), llm,
                new InterviewProperties(70, java.time.Duration.ofMinutes(3)), mock(InterviewRepository.class), mock(TransactionTemplate.class), mock(FollowUpPolicy.class),
                mock(CompanyCatalog.class));
    }

    // ===== start =====

    private static LlmStartResult questions(int n, String category) {
        return new LlmStartResult(IntStream.rangeClosed(1, n)
                .mapToObj(i -> new LlmQuestion(category, "질문" + i, "의도" + i))
                .toList());
    }

    @Test
    void start_assignsServerIds_q1ToQn() {
        List<Question> res = InterviewService.toQuestions(new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", "a"),
                new LlmQuestion("인성", "B", "b"),
                new LlmQuestion("경험", "C", "c"))), 3);

        assertThat(res).extracting(Question::id).containsExactly("q1", "q2", "q3");
        assertThat(res).extracting(Question::question).containsExactly("A", "B", "C");
    }

    @Test
    void start_moreQuestionsThanCount_trimmed() {
        List<Question> res = InterviewService.toQuestions(questions(7, "기술"), 5);

        assertThat(res).extracting(Question::question)
                .containsExactly("질문1", "질문2", "질문3", "질문4", "질문5");
    }

    @Test
    void start_unknownCategory_replacedWithEtc() {
        List<Question> res = InterviewService.toQuestions(new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", "a"),
                new LlmQuestion("Technical", "B", "b"),
                new LlmQuestion(null, "C", "c"))), 3);

        assertThat(res).extracting(Question::category).containsExactly("기술", "기타", "기타");
    }

    @Test
    void start_overlongQuestion_truncatedToColumnLength() {
        List<Question> res = InterviewService.toQuestions(new LlmStartResult(List.of(
                new LlmQuestion("기술", "가".repeat(600), "나".repeat(300)))), 1);

        assertThat(res.get(0).question()).hasSize(InterviewService.QUESTION_MAX_LENGTH);
        assertThat(res.get(0).intent()).hasSize(InterviewService.INTENT_MAX_LENGTH);
    }

    @Test
    void start_validatorRejectsFewerQuestions() {
        LlmJsonCaller.Validator<LlmStartResult> validator = InterviewService.startValidator(5, false);

        assertThat(validator.validate(questions(4, "기술"))).isNotNull();
        assertThat(validator.validate(new LlmStartResult(null))).isNotNull();
        assertThat(validator.validate(new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", ""), new LlmQuestion("기술", " ", ""),
                new LlmQuestion("기술", "C", ""), new LlmQuestion("기술", "D", ""),
                new LlmQuestion("기술", "E", ""))))).as("빈 질문 포함").isNotNull();
        assertThat(validator.validate(questions(5, "기술"))).isNull();
        assertThat(validator.validate(questions(6, "기술"))).isNull();
    }

    @Test
    void startValidator_aiQuestionCount() {
        LlmStartResult noAi = questions(5, "기술");
        LlmStartResult oneAi = new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", ""), new LlmQuestion("AI활용", "B", ""),
                new LlmQuestion("경험", "C", ""), new LlmQuestion("인성", "D", ""),
                new LlmQuestion("기술", "E", "")));
        LlmStartResult twoAi = new LlmStartResult(List.of(
                new LlmQuestion("AI활용", "A", ""), new LlmQuestion(" AI활용 ", "B", ""),
                new LlmQuestion("경험", "C", ""), new LlmQuestion("인성", "D", ""),
                new LlmQuestion("기술", "E", "")));
        LlmStartResult aiBeyondCount = new LlmStartResult(List.of(
                new LlmQuestion("기술", "A", ""), new LlmQuestion("기술", "B", ""),
                new LlmQuestion("경험", "C", ""), new LlmQuestion("인성", "D", ""),
                new LlmQuestion("기술", "E", ""), new LlmQuestion("AI활용", "F", "")));

        assertThat(InterviewService.startValidator(5, true).validate(oneAi)).isNull();
        assertThat(InterviewService.startValidator(5, true).validate(noAi)).as("AI 0개").isNotNull();
        assertThat(InterviewService.startValidator(5, true).validate(twoAi)).as("AI 2개").isNotNull();
        assertThat(InterviewService.startValidator(5, true).validate(aiBeyondCount))
                .as("잘려 나갈 6번째 질문의 AI는 세지 않음").isNotNull();
        assertThat(InterviewService.startValidator(5, false).validate(noAi)).isNull();
        assertThat(InterviewService.startValidator(5, false).validate(oneAi)).as("비활성인데 AI 1개").isNotNull();
    }

    @Test
    void start_aiCategoryKept() {
        List<Question> res = InterviewService.toQuestions(new LlmStartResult(List.of(
                new LlmQuestion("AI활용", "A", "a"))), 1);
        assertThat(res.get(0).category()).isEqualTo("AI활용");
    }

    // ===== finish =====

    private static List<ItemEvaluation> items(int... scores) {
        return Arrays.stream(scores).mapToObj(s -> new ItemEvaluation(s, "fb", "better")).toList();
    }

    @Test
    void finish_passRecalculatedFromTotal() {
        FinishResponse res = service.toFinishResponse(
                new LlmFinishResult(50, true, "요약", List.of("s"), List.of("w"), items(5, 5)));

        assertThat(res.total()).isEqualTo(50);
        assertThat(res.pass()).as("LLM이 pass=true를 줘도 total 50이면 불합격").isFalse();
    }

    @Test
    void finish_passTrueWhenTotalAtThreshold() {
        FinishResponse res = service.toFinishResponse(
                new LlmFinishResult(70, false, "요약", List.of(), List.of(), items(7, 7)));

        assertThat(res.pass()).isTrue();
    }

    @Test
    void finish_scoreOutOfRange_clamped() {
        FinishResponse res = service.toFinishResponse(
                new LlmFinishResult(60, null, "요약", List.of(), List.of(), items(15, -3, 7)));

        assertThat(res.items()).extracting(ItemEvaluation::score).containsExactly(10, 0, 7);
    }

    @Test
    void finish_totalOutOfRange_clamped() {
        assertThat(service.toFinishResponse(
                new LlmFinishResult(130, null, "요약", List.of(), List.of(), items(10))).total()).isEqualTo(100);
    }

    @Test
    void finish_totalNegative_clampedToZero() {
        FinishResponse res = service.toFinishResponse(
                new LlmFinishResult(-20, true, "요약", List.of(), List.of(), items(0)));
        assertThat(res.total()).isZero();
        assertThat(res.pass()).isFalse();
    }

    @Test
    void finish_nullLists_becomeEmpty() {
        FinishResponse res = service.toFinishResponse(new LlmFinishResult(40, null, null, null, null,
                List.of(new ItemEvaluation(4, null, null))));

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

    // ===== answer: 서버 필터 =====

    @Test
    void skipReason_everyCodeHasKoreanUserMessage() {
        for (SkipReason reason : SkipReason.values()) {
            assertThat(reason.userMessage()).as(reason.name()).isNotBlank().doesNotContain(reason.name());
        }
        assertThat(SkipReason.TOO_SHORT.userMessage()).isEqualTo("답변이 너무 짧아 평가할 내용이 없습니다");
    }

    private static final String NORMAL_ANSWER = "주문 서비스에서 READ COMMITTED를 쓰고, 재고 차감만 비관적 락을 걸었습니다.";

    @Test
    void skipReason_isFollow() {
        assertThat(InterviewService.skipReason(true, NORMAL_ANSWER)).isEqualTo(SkipReason.IS_FOLLOW);
    }

    @Test
    void skipReason_normalAnswer_passesToLlm() {
        assertThat(InterviewService.skipReason(false, NORMAL_ANSWER)).isNull();
    }

    @Test
    void skipReason_tooShort() {
        assertThat(InterviewService.skipReason(false, "  ㅁㄴㅇㄹ  ")).isEqualTo(SkipReason.TOO_SHORT);
    }

    @Test
    void skipReason_evasiveShortAnswer() {
        assertThat(InterviewService.skipReason(false, "그 부분은 잘 모르겠습니다. 공부해 보겠습니다."))
                .isEqualTo(SkipReason.EVASIVE);
    }

    @Test
    void skipReason_evasivePhraseInLongAnswer_notSkipped() {
        String answer = "처음엔 잘 모르겠어서 공식 문서와 소스 코드를 찾아보며 격리 수준별 동작을 직접 테스트했습니다.";
        assertThat(answer.strip().length()).isGreaterThanOrEqualTo(InterviewService.EVASIVE_MAX_LENGTH);
        assertThat(InterviewService.skipReason(false, answer)).isNull();
    }

    @Test
    void answer_validatorRejectsBlankFollowQuestion() {
        LlmJsonCaller.Validator<LlmAnswerAssessment> validator = InterviewService.assessmentValidator();

        assertThat(validator.validate(new LlmAnswerAssessment(null, "", "q", ""))).as("level 없음").isNotNull();
        assertThat(validator.validate(new LlmAnswerAssessment("L5", "", "q", ""))).as("범위 밖").isNotNull();
        assertThat(validator.validate(new LlmAnswerAssessment("L2", "gap", "  ", ""))).as("후보 없음").isNotNull();
        assertThat(validator.validate(new LlmAnswerAssessment("L2", "gap", "q", ""))).isNull();
        assertThat(validator.validate(new LlmAnswerAssessment(" l3 ", "", "q", ""))).as("대소문자·공백 허용").isNull();
        assertThat(validator.validate(new LlmAnswerAssessment("L0", "", "", ""))).as("L0은 후보 없어도 됨").isNull();
    }
}
