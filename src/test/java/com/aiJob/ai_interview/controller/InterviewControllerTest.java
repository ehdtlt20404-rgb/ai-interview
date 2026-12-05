package com.aiJob.ai_interview.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

import com.aiJob.ai_interview.security.JsonErrorWriter;
import com.aiJob.ai_interview.security.SecurityConfig;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.aiJob.ai_interview.dto.CreateInterviewResponse;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.FollowUp;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.JobFamily;
import com.aiJob.ai_interview.dto.ItemEvaluation;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.SubmitAnswerRequest;
import com.aiJob.ai_interview.dto.SubmitAnswerResponse;
import com.aiJob.ai_interview.service.InterviewQueryService;
import com.aiJob.ai_interview.service.InterviewService;

@WebMvcTest(InterviewController.class)
// 실제 보안 설정(공개 API는 CSRF·로그인 없음)으로 슬라이스 테스트
@Import({SecurityConfig.class, JsonErrorWriter.class})
@ActiveProfiles("test")
class InterviewControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private InterviewService interviewService;

    @MockitoBean
    private InterviewQueryService interviewQueryService;

    // ===== POST /api/interviews =====

    private static final String DEFAULT_SKILLS = "[\"Java\",\"Spring MVC\"]";

    private ResultActions postCreate(String role, Integer count, String resume, String type) throws Exception {
        return postCreate(role, count, resume, type, DEFAULT_SKILLS);
    }

    private ResultActions postCreate(String role, Integer count, String resume, String type, String skillsJson)
            throws Exception {
        String roleJson = role == null ? "null" : "\"" + role + "\"";
        String resumeJson = resume == null ? "null" : "\"" + resume + "\"";
        String typeJson = type == null ? "null" : "\"" + type + "\"";
        String body = """
                {"role":%s,"companyTier":"SME","skills":%s,"career":"Y1_3","type":%s,"level":"NORMAL","count":%d,"resume":%s}
                """.formatted(roleJson, skillsJson, typeJson, count, resumeJson);
        return mockMvc.perform(post("/api/interviews")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void create_validRequest_returns200() throws Exception {
        when(interviewService.start(any(InterviewContext.class))).thenReturn(new CreateInterviewResponse(
                "iv-1", List.of(new Question("q1", "기술", "질문", "의도"))));

        postCreate("백엔드 개발자", 3, "이력", "TECH")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.interviewId").value("iv-1"))
                .andExpect(jsonPath("$.questions[0].id").value("q1"))
                .andExpect(jsonPath("$.questions[0].category").value("기술"));
    }

    @Test
    void create_blankRole_returns400() throws Exception {
        postCreate("   ", 3, null, "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void create_roleOver50_returns400() throws Exception {
        postCreate("가".repeat(51), 3, null, "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void create_countOutOfRange_returns400() throws Exception {
        postCreate("백엔드", 2, null, "TECH").andExpect(status().isBadRequest());
        postCreate("백엔드", 11, null, "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void create_resumeOver2000_returns400() throws Exception {
        postCreate("백엔드", 3, "a".repeat(2001), "TECH").andExpect(status().isBadRequest());
    }

    @Test
    void create_missingType_returns400() throws Exception {
        postCreate("백엔드", 3, null, null).andExpect(status().isBadRequest());
    }

    @Test
    void create_defaults_jobFamilyItAndAiQuestionTrue() throws Exception {
        when(interviewService.start(any(InterviewContext.class))).thenReturn(new CreateInterviewResponse("iv-1", List.of()));

        postCreate("백엔드", 3, null, "TECH").andExpect(status().isOk());

        ArgumentCaptor<InterviewContext> captor = ArgumentCaptor.forClass(InterviewContext.class);
        verify(interviewService).start(captor.capture());
        assertThat(captor.getValue().jobFamily()).isEqualTo(JobFamily.IT);
        assertThat(captor.getValue().aiQuestionEnabled()).isTrue();
        assertThat(captor.getValue().skills()).containsExactly("Java", "Spring MVC");
    }

    @Test
    void create_missingCompanyTier_returns400() throws Exception {
        mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"백엔드\",\"skills\":[\"Java\"],\"career\":\"NEW\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void validation_skillsEmpty_returns400() throws Exception {
        postCreate("백엔드", 3, null, "TECH", "[]")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
        postCreate("백엔드", 3, null, "TECH", "null").andExpect(status().isBadRequest());
        verifyNoInteractions(interviewService);
    }

    @Test
    void validation_skillsOver10_returns400() throws Exception {
        String eleven = java.util.stream.IntStream.rangeClosed(1, 11).mapToObj(i -> "\"s" + i + "\"")
                .collect(java.util.stream.Collectors.joining(",", "[", "]"));
        postCreate("백엔드", 3, null, "TECH", eleven).andExpect(status().isBadRequest());
        verifyNoInteractions(interviewService);
    }

    @Test
    void validation_skillOver30Chars_returns400() throws Exception {
        postCreate("백엔드", 3, null, "TECH", "[\"Java\",\"" + "a".repeat(31) + "\"]")
                .andExpect(status().isBadRequest());
        postCreate("백엔드", 3, null, "TECH", "[\"Java\",\"   \"]").andExpect(status().isBadRequest());
        verifyNoInteractions(interviewService);
    }

    // ===== POST /api/interviews/{id}/answers =====

    private ResultActions postAnswer(String questionIdJson, String answerJson) throws Exception {
        String body = "{\"questionId\":" + questionIdJson + ",\"answer\":" + answerJson + "}";
        return mockMvc.perform(post("/api/interviews/iv-1/answers")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void answer_validRequest_returns200() throws Exception {
        when(interviewService.answer(eq("iv-1"), any(SubmitAnswerRequest.class)))
                .thenReturn(SubmitAnswerResponse.saved(new FollowUp("q1-f", "꼬리질문", "의도")));

        postAnswer("\"q1\"", "\"충분히 긴 답변입니다. 경험을 근거로 설명했습니다.\"")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved").value(true))
                .andExpect(jsonPath("$.followUp.id").value("q1-f"))
                .andExpect(jsonPath("$.followUp.question").value("꼬리질문"));
    }

    @Test
    void answer_noFollowUp_returnsNullFollowUp() throws Exception {
        when(interviewService.answer(eq("iv-1"), any(SubmitAnswerRequest.class)))
                .thenReturn(SubmitAnswerResponse.saved(null));

        postAnswer("\"q1\"", "\"답변\"")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saved").value(true))
                .andExpect(jsonPath("$.followUp").isEmpty());
    }

    @Test
    void answer_blankAnswer_returns400() throws Exception {
        postAnswer("\"q1\"", "\"   \"").andExpect(status().isBadRequest());
        verifyNoInteractions(interviewService);
    }

    @Test
    void answer_answerOver2000_returns400() throws Exception {
        postAnswer("\"q1\"", "\"" + "a".repeat(2001) + "\"").andExpect(status().isBadRequest());
    }

    @Test
    void answer_blankQuestionId_returns400() throws Exception {
        postAnswer("\"\"", "\"답변\"").andExpect(status().isBadRequest());
        postAnswer("\"" + "q".repeat(21) + "\"", "\"답변\"").andExpect(status().isBadRequest());
    }

    // ===== POST /api/interviews/{id}/finish =====

    @Test
    void finish_returns200() throws Exception {
        when(interviewService.finish("iv-1")).thenReturn(new FinishResponse(
                72, true, "요약", List.of("강점"), List.of("약점"),
                List.of(new ItemEvaluation(7, "피드백", "개선"), new ItemEvaluation(8, "피드백", "개선"))));

        mockMvc.perform(post("/api/interviews/iv-1/finish"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(72))
                .andExpect(jsonPath("$.pass").value(true))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].score").value(7));
    }
}
