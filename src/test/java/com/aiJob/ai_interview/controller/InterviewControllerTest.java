package com.aiJob.ai_interview.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.aiJob.ai_interview.dto.AnswerRequest;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.FollowUpResponse;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.ItemEvaluation;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.StartResponse;
import com.aiJob.ai_interview.service.InterviewService;

@WebMvcTest(InterviewController.class)
@ActiveProfiles("test")
class InterviewControllerTest {

    private static final String CONTEXT_JSON =
            "{\"role\":\"백엔드\",\"career\":\"Y1_3\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private InterviewService interviewService;

    // ===== start =====

    private ResultActions postStart(String role, Integer count, String resume, String type) throws Exception {
        String roleJson = role == null ? "null" : "\"" + role + "\"";
        String resumeJson = resume == null ? "null" : "\"" + resume + "\"";
        String typeJson = type == null ? "null" : "\"" + type + "\"";
        String body = """
                {"context":{"role":%s,"career":"Y1_3","type":%s,"level":"NORMAL","count":%d,"resume":%s}}
                """.formatted(roleJson, typeJson, count, resumeJson);
        return mockMvc.perform(post("/api/interview/start")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void start_validRequest_returns200() throws Exception {
        when(interviewService.start(any(InterviewContext.class))).thenReturn(new StartResponse(List.of(
                new Question("q1", "기술", "질문", "의도"))));

        postStart("백엔드 개발자", 3, "이력", "TECH")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questions[0].id").value("q1"))
                .andExpect(jsonPath("$.questions[0].category").value("기술"));
    }

    @Test
    void start_blankRole_returns400() throws Exception {
        postStart("   ", 3, null, "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void start_roleOver50_returns400() throws Exception {
        postStart("가".repeat(51), 3, null, "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void start_countOutOfRange_returns400() throws Exception {
        postStart("백엔드", 2, null, "TECH").andExpect(status().isBadRequest());
        postStart("백엔드", 11, null, "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void start_resumeOver2000_returns400() throws Exception {
        postStart("백엔드", 3, "a".repeat(2001), "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void start_missingType_returns400() throws Exception {
        postStart("백엔드", 3, null, null).andExpect(status().isBadRequest());
    }

    // ===== finish =====

    private static String qa(String answer, boolean follow) {
        return "{\"question\":\"질문\",\"answer\":\"" + answer + "\",\"follow\":" + follow + ",\"category\":\"기술\"}";
    }

    private ResultActions postFinish(String qaListJson) throws Exception {
        String body = "{\"context\":" + CONTEXT_JSON + ",\"qaList\":" + qaListJson + "}";
        return mockMvc.perform(post("/api/interview/finish")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private static String qaListOf(int n) {
        return IntStream.range(0, n).mapToObj(i -> qa("답변" + i, false))
                .collect(Collectors.joining(",", "[", "]"));
    }

    @Test
    void finish_validRequest_returns200() throws Exception {
        when(interviewService.finish(any(InterviewContext.class), anyList())).thenReturn(new FinishResponse(
                72, true, "요약", List.of("강점"), List.of("약점"),
                List.of(new ItemEvaluation(7, "피드백", "개선"), new ItemEvaluation(8, "피드백", "개선"))));

        postFinish("[" + qa("답변1", false) + "," + qa("꼬리 답변", true) + "]")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(72))
                .andExpect(jsonPath("$.pass").value(true))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].score").value(7));
    }

    @Test
    void finish_emptyQaList_returns400() throws Exception {
        postFinish("[]").andExpect(status().isBadRequest());
    }

    @Test
    void finish_qaListOver20_returns400() throws Exception {
        postFinish(qaListOf(21)).andExpect(status().isBadRequest());
    }

    @Test
    void finish_answerOver2000_returns400() throws Exception {
        postFinish("[" + qa("a".repeat(2001), false) + "]").andExpect(status().isBadRequest());
    }

    // ===== answer =====

    private ResultActions postAnswer(String answerJson, int followUsed) throws Exception {
        String body = "{\"context\":" + CONTEXT_JSON + ",\"questionId\":\"q1\",\"question\":\"질문\","
                + "\"answer\":" + answerJson + ",\"follow\":false,\"followUsed\":" + followUsed + "}";
        return mockMvc.perform(post("/api/interview/answer")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void answer_validRequest_returns200() throws Exception {
        when(interviewService.answer(any(AnswerRequest.class)))
                .thenReturn(new FollowUpResponse(true, "q1-f", "꼬리질문", "의도"));

        postAnswer("\"충분히 긴 답변입니다. 경험을 근거로 설명했습니다.\"", 0)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.needFollow").value(true))
                .andExpect(jsonPath("$.id").value("q1-f"));
    }

    @Test
    void answer_blankAnswer_returns400() throws Exception {
        postAnswer("\"   \"", 0).andExpect(status().isBadRequest());
    }

    @Test
    void answer_answerOver2000_returns400() throws Exception {
        postAnswer("\"" + "a".repeat(2001) + "\"", 0).andExpect(status().isBadRequest());
    }

    @Test
    void answer_negativeFollowUsed_returns400() throws Exception {
        postAnswer("\"충분히 긴 답변입니다.\"", -1).andExpect(status().isBadRequest());
    }
}
