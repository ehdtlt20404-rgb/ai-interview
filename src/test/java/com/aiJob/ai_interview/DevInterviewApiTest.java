package com.aiJob.ai_interview;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.aiJob.ai_interview.domain.LlmCallLog;
import com.aiJob.ai_interview.llm.AnthropicLlmClient;
import com.aiJob.ai_interview.llm.LlmResult;
import com.aiJob.ai_interview.repository.InterviewRepository;
import com.aiJob.ai_interview.repository.LlmCallLogRepository;
import com.jayway.jsonpath.JsonPath;

/** local 프로필 전용 개발 API (재평가). LLM HTTP 클라이언트만 mock. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles({"test", "local"})
class DevInterviewApiTest {

    private static final String ANSWER = "주문 서비스에서 READ COMMITTED를 쓰고, 재고 차감만 비관적 락을 걸었습니다.";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private InterviewRepository interviewRepository;

    @Autowired
    private LlmCallLogRepository llmCallLogRepository;

    @Autowired
    private JdbcTemplate jdbc;

    @MockitoBean
    private AnthropicLlmClient llm;

    @AfterEach
    void cleanUp() {
        llmCallLogRepository.deleteAll();
        interviewRepository.deleteAll();
    }

    private static LlmResult ok(String json) {
        return new LlmResult(json, 100, 50, 7, "end_turn");
    }

    private static String finishJson(int total) {
        String items = IntStream.range(0, 3)
                .mapToObj(i -> "{\"score\":7,\"feedback\":\"피드백\",\"better\":\"개선\"}")
                .collect(Collectors.joining(","));
        return "{\"total\":" + total + ",\"summary\":\"요약\",\"strengths\":[],\"weaknesses\":[],\"items\":[" + items + "]}";
    }

    private String finishedInterview() throws Exception {
        String questions = IntStream.rangeClosed(1, 3)
                .mapToObj(i -> "{\"category\":\"기술\",\"question\":\"질문" + i + "\",\"intent\":\"의도\"}")
                .collect(Collectors.joining(",", "{\"questions\":[", "]}"));
        when(llm.call(eq("start"), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenReturn(ok(questions));
        when(llm.call(eq("answer"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok("{\"level\":\"L3\",\"gap\":\"\",\"followUpCandidate\":\"후보\",\"intent\":\"\"}"));
        when(llm.call(eq("finish"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok(finishJson(80)));

        String res = mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"백엔드\",\"companyTier\":\"SME\",\"skills\":[\"Java\",\"Spring MVC\"],\"includeAiQuestion\":false,\"career\":\"NEW\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(res, "$.interviewId");
        for (int i = 1; i <= 3; i++) {
            mockMvc.perform(post("/api/interviews/" + id + "/answers").contentType(MediaType.APPLICATION_JSON)
                            .content("{\"questionId\":\"q" + i + "\",\"answer\":\"" + ANSWER + "\"}"))
                    .andExpect(status().isOk());
        }
        mockMvc.perform(post("/api/interviews/" + id + "/finish")).andExpect(status().isOk());
        return id;
    }

    private List<Map<String, Object>> snapshot(String id) {
        List<Map<String, Object>> rows = new java.util.ArrayList<>(
                jdbc.queryForList("select * from interview where id = ?", id));
        rows.addAll(jdbc.queryForList("select * from interview_question where interview_id = ? order by seq", id));
        return rows;
    }

    @Test
    void reEvaluate_doesNotModifyDb() throws Exception {
        String id = finishedInterview();
        List<Map<String, Object>> before = snapshot(id);
        when(llm.call(eq("reevaluate"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok(finishJson(78)), ok(finishJson(82)), ok(finishJson(80)), ok(finishJson(79)),
                        ok(finishJson(130)));

        mockMvc.perform(post("/api/dev/interviews/" + id + "/re-evaluate").param("times", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totals").value(org.hamcrest.Matchers.contains(78, 82, 80, 79, 100)))
                .andExpect(jsonPath("$.mean").value(83.8))
                .andExpect(jsonPath("$.min").value(78))
                .andExpect(jsonPath("$.max").value(100))
                .andExpect(jsonPath("$.range").value(22));

        verify(llm, times(5)).call(eq("reevaluate"), anyString(), anyInt(), anyString(), anyString(), anyInt());
        assertThat(snapshot(id)).as("interview / interview_question 행 그대로").isEqualTo(before);
        assertThat(llmCallLogRepository.findAll()).filteredOn(l -> "reevaluate".equals(l.getOp()))
                .hasSize(5).allSatisfy(l -> assertThat(l.getInterviewId()).isEqualTo(id))
                .extracting(LlmCallLog::getOk).containsOnly(true);
    }

    @Test
    void reEvaluate_defaultTimesIsFive() throws Exception {
        String id = finishedInterview();
        when(llm.call(eq("reevaluate"), anyString(), anyInt(), anyString(), anyString(), anyInt()))
                .thenReturn(ok(finishJson(80)));

        mockMvc.perform(post("/api/dev/interviews/" + id + "/re-evaluate"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totals.length()").value(5))
                .andExpect(jsonPath("$.range").value(0));
    }

    @Test
    void reEvaluate_timesOutOfRange_returns400() throws Exception {
        mockMvc.perform(post("/api/dev/interviews/any/re-evaluate").param("times", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
        mockMvc.perform(post("/api/dev/interviews/any/re-evaluate").param("times", "11"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void reEvaluate_notFinished_returns409() throws Exception {
        String questions = IntStream.rangeClosed(1, 3)
                .mapToObj(i -> "{\"category\":\"기술\",\"question\":\"질문" + i + "\",\"intent\":\"의도\"}")
                .collect(Collectors.joining(",", "{\"questions\":[", "]}"));
        when(llm.call(eq("start"), anyString(), anyInt(), anyString(), anyString(), anyInt())).thenReturn(ok(questions));
        String res = mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"백엔드\",\"companyTier\":\"SME\",\"skills\":[\"Java\",\"Spring MVC\"],\"includeAiQuestion\":false,\"career\":\"NEW\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}"))
                .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(res, "$.interviewId");

        mockMvc.perform(post("/api/dev/interviews/" + id + "/re-evaluate"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_NOT_FINISHED"));
    }
}
