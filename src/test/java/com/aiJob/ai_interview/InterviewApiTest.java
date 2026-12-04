package com.aiJob.ai_interview;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.mockito.ArgumentCaptor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.domain.Interview;
import com.aiJob.ai_interview.domain.InterviewQuestion;
import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.domain.LlmCallLog;
import com.aiJob.ai_interview.exception.LlmException;
import com.aiJob.ai_interview.llm.AnthropicLlmClient;
import com.aiJob.ai_interview.llm.LlmResult;
import com.aiJob.ai_interview.repository.InterviewRepository;
import com.aiJob.ai_interview.repository.LlmCallLogRepository;
import com.jayway.jsonpath.JsonPath;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;

/** DB(H2 mem) + 실제 서비스/트랜잭션 + LLM HTTP 클라이언트만 mock으로 바꾼 면접 흐름 테스트. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class InterviewApiTest {

    private static final String LONG_ANSWER = "주문 서비스에서 READ COMMITTED를 쓰고, 재고 차감만 비관적 락을 걸었습니다.";

    @Autowired
    private MockMvc mockMvc;

    @MockitoSpyBean
    private InterviewRepository interviewRepository;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @PersistenceContext
    private EntityManager entityManager;

    @MockitoSpyBean
    private LlmCallLogRepository llmCallLogRepository;

    @MockitoBean
    private AnthropicLlmClient llm;

    @AfterEach
    void cleanUp() {
        llmCallLogRepository.deleteAll();
        interviewRepository.deleteAll();
    }

    // ===== LLM stub =====

    private static LlmResult ok(String json) {
        return new LlmResult(json, 100, 50, 7, "end_turn");
    }

    private void stubLlm(String op, String json) {
        when(llm.call(eq(op), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenReturn(ok(json));
    }

    private void verifyLlmCalls(String op, int count) {
        verify(llm, times(count)).call(eq(op), anyString(), anyInt(), anyString(), anyString(), anyInt());
    }

    private static String startJson(int n) {
        return IntStream.rangeClosed(1, n)
                .mapToObj(i -> "{\"category\":\"기술\",\"question\":\"질문" + i + "\",\"intent\":\"의도" + i + "\"}")
                .collect(Collectors.joining(",", "{\"questions\":[", "]}"));
    }

    /** 답변 수준 분류 응답. 테스트 면접은 SME(정책: L1만 꼬리질문, 최대 1개) */
    private static String assessment(String level, String gap, String candidate) {
        return "{\"level\":\"" + level + "\",\"gap\":\"" + gap + "\",\"followUpCandidate\":\"" + candidate
                + "\",\"intent\":\"깊이 확인\"}";
    }

    /** SME에서 꼬리질문 대상이 아닌 수준 */
    private static final String NO_FOLLOW = assessment("L3", "", "후보 질문");
    /** SME에서 꼬리질문 대상 수준 (L1) */
    private static final String NEED_FOLLOW = assessment("L1", "용어만 언급", "꼬리질문입니다");

    private static String finishJson(int n) {
        String items = IntStream.range(0, n)
                .mapToObj(i -> "{\"score\":" + (5 + i) + ",\"feedback\":\"피드백" + i + "\",\"better\":\"개선" + i + "\"}")
                .collect(Collectors.joining(","));
        return "{\"total\":80,\"pass\":false,\"summary\":\"요약\",\"strengths\":[\"강점\"],\"weaknesses\":[\"약점\"],"
                + "\"items\":[" + items + "]}";
    }

    // ===== API helpers =====

    private String createInterview(int count) throws Exception {
        stubLlm("start", startJson(count));
        String body = """
                {"role":"백엔드 개발자","companyTier":"SME","skills":["Java","Spring MVC"],"includeAiQuestion":false,"career":"Y1_3","type":"TECH","level":"NORMAL","count":%d,"resume":"이력"}
                """.formatted(count);
        String res = mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(res, "$.interviewId");
    }

    private ResultActions answer(String interviewId, String qid, String text) throws Exception {
        String body = "{\"questionId\":\"" + qid + "\",\"answer\":\"" + text + "\"}";
        return mockMvc.perform(post("/api/interviews/" + interviewId + "/answers")
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions finish(String interviewId) throws Exception {
        return mockMvc.perform(post("/api/interviews/" + interviewId + "/finish"));
    }

    private Interview load(String interviewId) {
        return interviewRepository.findWithQuestionsById(interviewId).orElseThrow();
    }

    private List<String> qids(String interviewId) {
        return load(interviewId).getQuestions().stream().map(InterviewQuestion::getQid).toList();
    }

    private void answerAll(String interviewId, int count) throws Exception {
        stubLlm("answer", NO_FOLLOW);
        for (int i = 1; i <= count; i++) {
            answer(interviewId, "q" + i, LONG_ANSWER).andExpect(status().isOk());
        }
    }

    // ===== start =====

    @Test
    void start_savesInterviewAndQuestions() throws Exception {
        String id = createInterview(3);

        Interview saved = load(id);
        assertThat(saved.getStatus()).isEqualTo(InterviewStatus.IN_PROGRESS);
        assertThat(saved.getRole()).isEqualTo("백엔드 개발자");
        assertThat(saved.getQuestionCount()).isEqualTo(3);
        assertThat(saved.getResume()).isEqualTo("이력");
        assertThat(qids(id)).containsExactly("q1", "q2", "q3");
        assertThat(saved.getQuestions()).extracting(InterviewQuestion::getQuestion)
                .containsExactly("질문1", "질문2", "질문3");
    }

    @Test
    void start_aiQuestionCountValidated() throws Exception {
        // includeAiQuestion=true인데 1차 응답에 AI활용 질문이 없음 → 검증 실패로 1회 재시도
        String noAi = startJson(3);
        String oneAi = "{\"questions\":[{\"category\":\"기술\",\"question\":\"질문1\",\"intent\":\"의도\"},"
                + "{\"category\":\"AI활용\",\"question\":\"AI를 업무에 어떻게 쓰셨나요?\",\"intent\":\"AI 활용\"},"
                + "{\"category\":\"경험\",\"question\":\"질문3\",\"intent\":\"의도\"}]}";
        when(llm.call(eq("start"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok(noAi), ok(oneAi));
        String body = """
                {"role":"백엔드","companyTier":"SME","skills":["Java"],"career":"NEW","type":"MIX","level":"NORMAL","count":3}
                """;

        String res = mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questions[1].category").value("AI활용"))
                .andReturn().getResponse().getContentAsString();

        verifyLlmCalls("start", 2);
        Interview saved = load(JsonPath.read(res, "$.interviewId"));
        assertThat(saved.isIncludeAiQuestion()).as("생략 시 기본 true").isTrue();
        assertThat(saved.getCompanyTier()).isEqualTo(com.aiJob.ai_interview.dto.CompanyTier.SME);
        assertThat(saved.getSkills()).containsExactly("Java");
    }

    @Test
    void start_aiQuestionCountWrongTwice_returns502() throws Exception {
        when(llm.call(eq("start"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok(startJson(3)));
        String body = """
                {"role":"백엔드","companyTier":"SME","skills":["Java"],"career":"NEW","type":"MIX","level":"NORMAL","count":3,"includeAiQuestion":true}
                """;

        mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("LLM_PARSE_ERROR"));
        verifyLlmCalls("start", 2);
        assertThat(interviewRepository.count()).as("실패 시 저장 안 함").isZero();
    }

    // ===== answers =====

    @Test
    void answer_savesAnswer() throws Exception {
        String id = createInterview(3);
        stubLlm("answer", NO_FOLLOW);

        answer(id, "q1", LONG_ANSWER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved").value(true))
                .andExpect(jsonPath("$.followUp").isEmpty());

        InterviewQuestion q1 = load(id).findQuestion("q1");
        assertThat(q1.getAnswer()).isEqualTo(LONG_ANSWER);
        assertThat(q1.getAnsweredAt()).isNotNull();
    }

    @Test
    void answer_unknownInterview_returns404() throws Exception {
        answer("no-such-interview", "q1", LONG_ANSWER)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("INTERVIEW_NOT_FOUND"));
    }

    @Test
    void answer_unknownQuestion_returns404() throws Exception {
        String id = createInterview(3);

        answer(id, "q9", LONG_ANSWER)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("QUESTION_NOT_FOUND"));
    }

    @Test
    void answer_alreadyAnswered_returns409() throws Exception {
        String id = createInterview(3);
        stubLlm("answer", NO_FOLLOW);
        answer(id, "q1", LONG_ANSWER).andExpect(status().isOk());

        answer(id, "q1", "두 번째 답변으로 덮어쓰기 시도입니다. 충분히 긴 답변.")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_ANSWERED"));
        assertThat(load(id).findQuestion("q1").getAnswer()).isEqualTo(LONG_ANSWER);
    }

    @Test
    void answer_notInProgress_returns409() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        stubLlm("finish", finishJson(3));
        finish(id).andExpect(status().isOk());

        answer(id, "q1", LONG_ANSWER)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_NOT_IN_PROGRESS"));
    }

    @Test
    void answer_followUpInsertedAfterParent() throws Exception {
        String id = createInterview(3);
        stubLlm("answer", NEED_FOLLOW);

        answer(id, "q2", LONG_ANSWER)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.followUp.id").value("q2-f"))
                .andExpect(jsonPath("$.followUp.question").value("꼬리질문입니다"))
                .andExpect(jsonPath("$.followUp.intent").value("깊이 확인"));

        Interview saved = load(id);
        assertThat(qids(id)).containsExactly("q1", "q2", "q2-f", "q3");
        assertThat(saved.getQuestions()).extracting(InterviewQuestion::getSeq).containsExactly(1, 2, 3, 4);
        InterviewQuestion followUp = saved.findQuestion("q2-f");
        assertThat(followUp.isFollow()).isTrue();
        assertThat(followUp.getParentQid()).isEqualTo("q2");
        assertThat(followUp.getCategory()).isEqualTo("기술");
    }

    @Test
    void answer_followLimitCountedFromDb() throws Exception {
        // SME 정책: 최대 1개. 클라이언트는 사용 횟수를 보내지 않고, 서버가 DB의 꼬리질문 수로 센다
        String id = createInterview(3);
        stubLlm("answer", NEED_FOLLOW);

        answer(id, "q1", LONG_ANSWER).andExpect(jsonPath("$.followUp.id").value("q1-f"));
        answer(id, "q1-f", LONG_ANSWER).andExpect(jsonPath("$.followUp").isEmpty()); // IS_FOLLOW (분류 안 함)
        answer(id, "q2", LONG_ANSWER).andExpect(jsonPath("$.followUp").isEmpty()); // L1이지만 LIMIT

        verifyLlmCalls("answer", 2);
        Interview saved = load(id);
        assertThat(saved.followUpCount()).isEqualTo(1);
        assertThat(saved.findQuestion("q2").getAnswerLevel()).as("LIMIT이어도 수준은 기록").isEqualTo(AnswerLevel.L1);
        assertThat(saved.findQuestion("q1-f").getAnswerLevel()).as("꼬리질문 답변은 분류 안 함").isNull();
        assertThat(qids(id)).containsExactly("q1", "q1-f", "q2", "q3");
    }

    @Test
    void answer_llmLevelSaved_withGap() throws Exception {
        String id = createInterview(3);
        stubLlm("answer", assessment("L2", "정확한 정의와 원리 설명이 부족함", "트랜잭션 격리 수준별 차이는?"));

        answer(id, "q1", LONG_ANSWER).andExpect(status().isOk()).andExpect(jsonPath("$.followUp").isEmpty());
        answer(id, "q2", "ㅁㄴㅇㄹ").andExpect(status().isOk()); // TOO_SHORT → LLM 없이 L0

        Interview saved = load(id);
        assertThat(saved.findQuestion("q1").getAnswerLevel()).isEqualTo(AnswerLevel.L2);
        assertThat(saved.findQuestion("q1").getAnswerGap()).isEqualTo("정확한 정의와 원리 설명이 부족함");
        assertThat(saved.findQuestion("q2").getAnswerLevel()).isEqualTo(AnswerLevel.L0);
        assertThat(saved.findQuestion("q2").getAnswerGap()).isEqualTo("답변이 너무 짧아 평가할 내용이 없습니다");
        assertThat(saved.findQuestion("q3").getAnswerLevel()).isNull();
        verifyLlmCalls("answer", 1);
    }

    @Test
    void storesUserFriendlyGapForTooShortAnswer(CapturedOutput output) throws Exception {
        String id = createInterview(3);

        answer(id, "q1", "ㅁㄴㅇㄹ").andExpect(status().isOk());                       // TOO_SHORT
        answer(id, "q2", "잘 모르겠습니다. 공부하겠습니다.").andExpect(status().isOk()); // EVASIVE

        Interview saved = load(id);
        assertThat(saved.findQuestion("q1").getAnswerLevel()).isEqualTo(AnswerLevel.L0);
        assertThat(saved.findQuestion("q1").getAnswerGap()).isEqualTo("답변이 너무 짧아 평가할 내용이 없습니다");
        assertThat(saved.findQuestion("q2").getAnswerGap())
                .isEqualTo("구체적인 답변 없이 모른다고 답해 평가할 내용이 없습니다");
        // 저장값에는 코드가 없고, 로그에는 기존 포맷 그대로 코드가 남는다
        assertThat(saved.getQuestions()).extracting(InterviewQuestion::getAnswerGap)
                .noneMatch(gap -> gap != null && (gap.contains("서버 필터") || gap.contains("TOO_SHORT")));
        assertThat(output.getOut())
                .contains("[FOLLOW] skip reason=TOO_SHORT qid=q1")
                .contains("[FOLLOW] skip reason=EVASIVE qid=q2");
        verifyLlmCalls("answer", 0);
    }

    @Test
    void answer_followUpUsesCandidate_whenPolicyAsks(CapturedOutput output) throws Exception {
        String id = createInterview(3);
        when(llm.call(eq("answer"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok(assessment("L2", "근거 부족", "L2 후보")))          // SME: L2는 대상 아님
                .thenReturn(ok(assessment("L1", "용어만 언급", "MVC 요청 흐름을 순서대로 말해 주세요")));

        answer(id, "q1", LONG_ANSWER).andExpect(jsonPath("$.followUp").isEmpty());
        answer(id, "q2", LONG_ANSWER)
                .andExpect(jsonPath("$.followUp.id").value("q2-f"))
                .andExpect(jsonPath("$.followUp.question").value("MVC 요청 흐름을 순서대로 말해 주세요"));

        assertThat(output.getOut())
                .contains("[FOLLOW] qid=q1 tier=SME level=L2 decision=SKIP reason=LEVEL_NOT_TARGET")
                .contains("[FOLLOW] qid=q2 tier=SME level=L1 decision=ASK reason=ASK");
        assertThat(load(id).findQuestion("q2-f").getQuestion()).isEqualTo("MVC 요청 흐름을 순서대로 말해 주세요");
    }

    @Test
    void answer_levelMissingCandidate_retriedOnce() throws Exception {
        String id = createInterview(3);
        when(llm.call(eq("answer"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok(assessment("L1", "용어만", "")))
                .thenReturn(ok(assessment("L1", "용어만", "다시 만든 후보")));

        answer(id, "q1", LONG_ANSWER).andExpect(jsonPath("$.followUp.question").value("다시 만든 후보"));

        verifyLlmCalls("answer", 2);
    }

    @Test
    void answer_evasiveLongAnswer_notSkipped() throws Exception {
        String id = createInterview(3);
        stubLlm("answer", NO_FOLLOW);

        answer(id, "q1", "처음엔 잘 모르겠어서 공식 문서와 소스 코드를 찾아보며 격리 수준별 동작을 직접 테스트했습니다.")
                .andExpect(status().isOk());
        answer(id, "q2", "잘 모르겠습니다. 다음에 공부하겠습니다.").andExpect(status().isOk());

        verifyLlmCalls("answer", 1);
    }

    // ===== finish =====

    @Test
    void finish_incomplete_returns409() throws Exception {
        String id = createInterview(3);
        stubLlm("answer", NO_FOLLOW);
        answer(id, "q1", LONG_ANSWER);

        finish(id)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_INCOMPLETE"));
        verifyLlmCalls("finish", 0);
        assertThat(load(id).getStatus()).isEqualTo(InterviewStatus.IN_PROGRESS);
    }

    @Test
    void finish_twice_secondReturns409_andLlmCalledOnce() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        stubLlm("finish", finishJson(3));

        finish(id)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(80))
                .andExpect(jsonPath("$.pass").value(true))
                .andExpect(jsonPath("$.items.length()").value(3));
        finish(id)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_ALREADY_FINISHED"));

        verifyLlmCalls("finish", 1);
        Interview saved = load(id);
        assertThat(saved.getStatus()).isEqualTo(InterviewStatus.FINISHED);
        assertThat(saved.getTotal()).isEqualTo(80);
        assertThat(saved.getPass()).isTrue();
        assertThat(saved.getStrengths()).containsExactly("강점");
        assertThat(saved.getFinishedAt()).isNotNull();
        assertThat(saved.getQuestions()).extracting(InterviewQuestion::getScore).containsExactly(5, 6, 7);
    }

    @Test
    void finish_usesOnlyDbStoredAnswers() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        List<String> users = new ArrayList<>();
        when(llm.call(eq("finish"), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenAnswer(inv -> {
            users.add(inv.getArgument(4));
            return ok(finishJson(3));
        });

        finish(id).andExpect(status().isOk());

        assertThat(users).hasSize(1);
        assertThat(users.get(0)).contains("질문1", "질문2", "질문3", LONG_ANSWER);
    }

    @Test
    void finish_llmFails_statusFailed_andRetryAllowed() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        when(llm.call(eq("finish"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenThrow(new LlmException(LlmException.Type.LLM_API_ERROR, "LLM API 호출에 실패했습니다 (status=500)"))
                .thenReturn(ok(finishJson(3)));

        finish(id)
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("LLM_API_ERROR"));
        assertThat(load(id).getStatus()).isEqualTo(InterviewStatus.FAILED);

        finish(id).andExpect(status().isOk());
        assertThat(load(id).getStatus()).isEqualTo(InterviewStatus.FINISHED);
        verifyLlmCalls("finish", 2);
    }

    @Test
    void finish_noTransactionDuringLlmCall() throws Exception {
        List<String> inTransaction = new ArrayList<>();
        when(llm.call(anyString(), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenAnswer(inv -> {
            if (TransactionSynchronizationManager.isActualTransactionActive()) {
                inTransaction.add(inv.getArgument(0));
            }
            String op = inv.getArgument(0);
            return switch (op) {
                case "start" -> ok(startJson(3));
                case "answer" -> ok(NO_FOLLOW);
                default -> ok(finishJson(3));
            };
        });
        String body = "{\"role\":\"백엔드\",\"companyTier\":\"SME\",\"skills\":[\"Java\",\"Spring MVC\"],\"includeAiQuestion\":false,\"career\":\"NEW\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}";
        String res = mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(res, "$.interviewId");
        for (int i = 1; i <= 3; i++) {
            answer(id, "q" + i, LONG_ANSWER).andExpect(status().isOk());
        }

        finish(id).andExpect(status().isOk());

        verifyLlmCalls("finish", 1);
        assertThat(inTransaction).as("트랜잭션 안에서 실행된 LLM 호출 op").isEmpty();
    }

    // ===== llm_call_log =====

    @Test
    void llmCallLog_savedPerCall() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        stubLlm("finish", finishJson(3));
        finish(id).andExpect(status().isOk());

        List<LlmCallLog> logs = llmCallLogRepository.findAll();
        assertThat(logs).extracting(LlmCallLog::getOp).containsExactly("start", "answer", "answer", "answer", "finish");
        assertThat(logs).allSatisfy(l -> {
            assertThat(l.getInterviewId()).isEqualTo(id);
            assertThat(l.getOk()).isTrue();
            assertThat(l.getTruncated()).isFalse();
            assertThat(l.getInTok()).isEqualTo(100);
            assertThat(l.getOutTok()).isEqualTo(50);
            assertThat(l.getRetry()).isZero();
            assertThat(l.getCreatedAt()).isNotNull();
        });
        assertThat(logs.get(0).getMaxTok()).isEqualTo(300);
        assertThat(logs.get(4).getModel()).isEqualTo("test-eval-model");
    }

    @Test
    void llmCallLog_failedCallSavedWithOkFalse() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        when(llm.call(eq("finish"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenThrow(new LlmException(LlmException.Type.LLM_RATE_LIMITED, "LLM API 요청 한도를 초과했습니다"));

        finish(id).andExpect(status().isServiceUnavailable());

        LlmCallLog last = llmCallLogRepository.findAll().getLast();
        assertThat(last.getOp()).isEqualTo("finish");
        assertThat(last.getOk()).isFalse();
        assertThat(last.getInterviewId()).isEqualTo(id);
    }

    @Test
    void llmCallLog_saveFailure_doesNotBreakRequest() throws Exception {
        doThrow(new IllegalStateException("log table unavailable")).when(llmCallLogRepository).save(any());

        String id = createInterview(3);
        answerAll(id, 3);
        stubLlm("finish", finishJson(3));
        finish(id).andExpect(status().isOk());

        assertThat(load(id).getStatus()).isEqualTo(InterviewStatus.FINISHED);
        verify(llmCallLogRepository, times(5)).save(any());
        verify(llmCallLogRepository, never()).saveAll(any());
        assertThat(llmCallLogRepository.count()).isZero();
    }

    // ===== EVALUATING 고착 복구 =====

    private void forceEvaluating(String interviewId, LocalDateTime startedAt) {
        jdbc.update("update interview set status = 'EVALUATING', evaluating_started_at = ? where id = ?",
                Timestamp.valueOf(startedAt), interviewId);
    }

    @Test
    void finish_staleEvaluating_allowsRetry() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        // 평가 도중 서버가 죽어 EVALUATING으로 남은 상황 (timeout 3분보다 오래됨)
        forceEvaluating(id, LocalDateTime.now().minusMinutes(10));
        stubLlm("finish", finishJson(3));

        finish(id).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(80));

        Interview saved = load(id);
        assertThat(saved.getStatus()).isEqualTo(InterviewStatus.FINISHED);
        assertThat(saved.getEvaluatingStartedAt()).isAfter(LocalDateTime.now().minusMinutes(1));
        verifyLlmCalls("finish", 1);
    }

    @Test
    void finish_recentEvaluating_returns409() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        LocalDateTime startedAt = LocalDateTime.now().minusSeconds(30);
        forceEvaluating(id, startedAt);

        finish(id)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_ALREADY_FINISHED"));

        verifyLlmCalls("finish", 0);
        assertThat(load(id).getStatus()).isEqualTo(InterviewStatus.EVALUATING);
    }

    @Test
    void finish_supersededEvaluation_resultDiscarded() throws Exception {
        String id = createInterview(3);
        answerAll(id, 3);
        LocalDateTime takenOverAt = LocalDateTime.now().plusSeconds(5).withNano(0);
        // 이 요청의 LLM 평가 도중 다른 요청이 stale로 판단해 평가를 이어받은 상황
        when(llm.call(eq("finish"), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenAnswer(inv -> {
            forceEvaluating(id, takenOverAt);
            return ok(finishJson(3));
        });

        finish(id)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_ALREADY_FINISHED"));

        Interview saved = load(id);
        assertThat(saved.getStatus()).as("늦게 끝난 결과를 저장하지도, FAILED로 바꾸지도 않음")
                .isEqualTo(InterviewStatus.EVALUATING);
        assertThat(saved.getEvaluatingStartedAt()).isEqualTo(takenOverAt);
        assertThat(saved.getTotal()).isNull();
    }

    // ===== 동시성 충돌 =====

    @Test
    void answer_optimisticLockConflict_returnsConcurrentUpdate() throws Exception {
        String id = createInterview(3);
        TransactionTemplate requiresNew = new TransactionTemplate(transactionManager);
        requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        // 답변 트랜잭션이 면접을 읽은 직후, 다른 요청이 같은 면접을 먼저 변경·커밋한 상황
        // 리포지토리 spy는 JDK 프록시라 callRealMethod 불가 → 같은 락 모드 조회를 EntityManager로 직접 수행
        doAnswer(inv -> {
            Optional<Interview> found = entityManager
                    .createQuery("select i from Interview i where i.id = :id", Interview.class)
                    .setParameter("id", id)
                    .setLockMode(LockModeType.OPTIMISTIC_FORCE_INCREMENT)
                    .getResultStream().findFirst();
            requiresNew.executeWithoutResult(s ->
                    jdbc.update("update interview set version = version + 1 where id = ?", id));
            return found;
        }).when(interviewRepository).findForUpdateById(id);

        answer(id, "q1", LONG_ANSWER)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONCURRENT_UPDATE"))
                .andExpect(jsonPath("$.message").value("다른 요청과 충돌했습니다. 다시 시도해 주세요"));

        assertThat(load(id).findQuestion("q1").isAnswered()).as("충돌한 트랜잭션은 롤백").isFalse();
        verifyLlmCalls("answer", 0);
    }

    // ===== 개발용 재평가 API =====

    @Test
    void reEvaluate_notRegisteredWithoutLocalProfile() throws Exception {
        String id = createInterview(3);

        mockMvc.perform(post("/api/dev/interviews/" + id + "/re-evaluate").param("times", "3"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        verifyLlmCalls("finish", 0);
        verifyLlmCalls("reevaluate", 0);
    }

    // ===== 회사 카탈로그 (5-1d) =====

    private String startUserPrompt() {
        ArgumentCaptor<String> user = ArgumentCaptor.forClass(String.class);
        verify(llm).call(eq("start"), anyString(), anyInt(), anyString(), user.capture(), anyInt());
        return user.getValue();
    }

    @Test
    void startWithCompanyIdOverridesTierAndName() throws Exception {
        stubLlm("start", startJson(3));
        // 요청의 tier·회사명은 무시하고 카탈로그(임베디드 SME 칩앤보드)를 따른다
        String body = """
                {"role":"펌웨어 개발자","companyTier":"LARGE","companyName":"가짜회사","companyId":"embedded-sme","skills":["Java"],"includeAiQuestion":false,"career":"NEW","type":"TECH","level":"NORMAL","count":3}
                """;
        String res = mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        Interview saved = load(JsonPath.read(res, "$.interviewId"));
        assertThat(saved.getCompanyTier()).isEqualTo(CompanyTier.SME);
        assertThat(saved.getCompanyName()).isEqualTo("칩앤보드");
        assertThat(saved.getCompanyId()).isEqualTo("embedded-sme");
        String user = startUserPrompt();
        assertThat(user).contains("<posting>", "필수 스택(requiredSkills): C, C++, RTOS", "</posting>",
                "지원 회사명: 칩앤보드", "회사 유형: 중소기업");
        assertThat(user).doesNotContain("가짜회사");
    }

    @Test
    void startWithCompanyIdNeedsNoTier() throws Exception {
        stubLlm("start", startJson(3));
        String body = """
                {"role":"데이터 엔지니어","companyId":"data-ai-large","skills":["Python"],"includeAiQuestion":false,"career":"NEW","type":"TECH","level":"NORMAL","count":3}
                """;
        mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());
        // tier도 companyId도 없으면 400
        String noTier = """
                {"role":"데이터 엔지니어","skills":["Python"],"career":"NEW","type":"TECH","level":"NORMAL","count":3}
                """;
        mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(noTier))
                .andExpect(status().isBadRequest());
    }

    @Test
    void startWithUnknownCompanyIdReturns404WithoutLlmCall() throws Exception {
        String body = """
                {"role":"개발자","companyTier":"SME","companyId":"no-such","skills":["Java"],"career":"NEW","type":"TECH","level":"NORMAL","count":3}
                """;
        mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("COMPANY_NOT_FOUND"));
        verifyLlmCalls("start", 0);
        assertThat(interviewRepository.count()).isZero();
    }

    @Test
    void startWithoutCompanyIdKeepsLegacyBehavior() throws Exception {
        String id = createInterview(3);

        Interview saved = load(id);
        assertThat(saved.getCompanyTier()).isEqualTo(CompanyTier.SME);
        assertThat(saved.getCompanyId()).isNull();
        assertThat(saved.getCompanyName()).isNull();
        assertThat(startUserPrompt()).doesNotContain("<posting>");
    }
}
