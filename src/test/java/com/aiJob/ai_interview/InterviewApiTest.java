package com.aiJob.ai_interview;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionSynchronizationManager;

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

/** DB(H2 mem) + 실제 서비스/트랜잭션 + LLM HTTP 클라이언트만 mock으로 바꾼 면접 흐름 테스트. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class InterviewApiTest {

    private static final String LONG_ANSWER = "주문 서비스에서 READ COMMITTED를 쓰고, 재고 차감만 비관적 락을 걸었습니다.";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private InterviewRepository interviewRepository;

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

    private static final String NO_FOLLOW = "{\"needFollow\":false,\"question\":\"\",\"intent\":\"\"}";
    private static final String NEED_FOLLOW = "{\"needFollow\":true,\"question\":\"꼬리질문입니다\",\"intent\":\"깊이 확인\"}";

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
                {"role":"백엔드 개발자","career":"Y1_3","type":"TECH","level":"NORMAL","count":%d,"resume":"이력"}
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
        // count=3 → 상한 ceil(3/2)=2. 클라이언트는 사용 횟수를 보내지 않는다
        String id = createInterview(3);
        stubLlm("answer", NEED_FOLLOW);

        answer(id, "q1", LONG_ANSWER).andExpect(jsonPath("$.followUp.id").value("q1-f"));
        answer(id, "q1-f", LONG_ANSWER).andExpect(jsonPath("$.followUp").isEmpty()); // IS_FOLLOW
        answer(id, "q2", LONG_ANSWER).andExpect(jsonPath("$.followUp.id").value("q2-f"));
        answer(id, "q3", LONG_ANSWER).andExpect(jsonPath("$.followUp").isEmpty()); // LIMIT

        verifyLlmCalls("answer", 2);
        assertThat(load(id).followUpCount()).isEqualTo(2);
        assertThat(qids(id)).containsExactly("q1", "q1-f", "q2", "q2-f", "q3");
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
        String body = "{\"role\":\"백엔드\",\"career\":\"NEW\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}";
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
}
