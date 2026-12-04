package com.aiJob.ai_interview.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.StartResponse;
import com.aiJob.ai_interview.service.InterviewService;

@WebMvcTest(InterviewController.class)
@ActiveProfiles("test")
class InterviewControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private InterviewService interviewService;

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
}
