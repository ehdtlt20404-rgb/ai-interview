package com.aiJob.ai_interview.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.http.HttpStatus;

import com.aiJob.ai_interview.controller.InterviewController;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.service.InterviewService;

@WebMvcTest(InterviewController.class)
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class GlobalExceptionHandlerTest {

    private static final String VALID_START =
            "{\"context\":{\"role\":\"백엔드\",\"career\":\"Y1_3\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}}";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private InterviewService interviewService;

    private ResultActions postStart(String body) throws Exception {
        return mockMvc.perform(post("/api/interview/start")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void invalidInput_returnsErrorResponseFormat() throws Exception {
        postStart(VALID_START.replace("\"백엔드\"", "\"  \""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("context.role: ")))
                .andExpect(jsonPath("$.timestamp").doesNotExist());
    }

    @Test
    void malformedJson_returns400InvalidInput() throws Exception {
        postStart("{\"context\":{\"role\":")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.message").value("요청 형식이 올바르지 않습니다"));
    }

    @Test
    void unknownEnum_returns400InvalidInput() throws Exception {
        postStart(VALID_START.replace("\"TECH\"", "\"TECHH\""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.message").value("요청 형식이 올바르지 않습니다"));
    }

    @Test
    void llmParseError_returns502(CapturedOutput output) throws Exception {
        when(interviewService.start(any(InterviewContext.class))).thenThrow(new LlmException(
                LlmException.Type.LLM_PARSE_ERROR, "LLM 응답을 해석하지 못했습니다"));

        postStart(VALID_START)
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("LLM_PARSE_ERROR"))
                .andExpect(jsonPath("$.message").value("AI 응답을 처리하지 못했습니다. 다시 시도해 주세요"));
        assertThat(output.getOut()).contains("[ERR] code=LLM_PARSE_ERROR path=/api/interview/start cause=");
    }

    @Test
    void llmApiError_returns502(CapturedOutput output) throws Exception {
        HttpClientErrorException cause = HttpClientErrorException.create(
                HttpStatus.UNAUTHORIZED, "Unauthorized", null, "{\"error\":\"invalid x-api-key\"}".getBytes(), null);
        when(interviewService.start(any(InterviewContext.class))).thenThrow(new LlmException(
                LlmException.Type.LLM_API_ERROR, "LLM API 호출에 실패했습니다 (status=401)", cause));

        postStart(VALID_START)
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("LLM_API_ERROR"))
                .andExpect(jsonPath("$.message").value("AI 서비스 호출에 실패했습니다"));

        String out = output.getOut();
        assertThat(out).containsPattern("WARN .*\\[ERR] code=LLM_API_ERROR path=/api/interview/start cause=.*status=401");
        assertThat(out).as("WARN 1줄, 스택트레이스 없음").doesNotContain("\tat com.aiJob").doesNotContain("\tat org.");
    }

    @Test
    void llmRateLimited_returns503() throws Exception {
        when(interviewService.start(any(InterviewContext.class))).thenThrow(new LlmException(
                LlmException.Type.LLM_RATE_LIMITED, "LLM API 요청 한도를 초과했습니다"));

        postStart(VALID_START)
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("LLM_RATE_LIMITED"))
                .andExpect(jsonPath("$.message").value("요청이 많습니다. 잠시 후 다시 시도해 주세요"));
    }

    @Test
    void unexpectedException_returns500_withoutLeakingMessage() throws Exception {
        when(interviewService.start(any(InterviewContext.class)))
                .thenThrow(new IllegalStateException("SECRET-internal-detail sk-ant-xxxx"));

        String body = postStart(VALID_START)
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
                .andExpect(jsonPath("$.message").value("서버 오류가 발생했습니다"))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("SECRET").doesNotContain("sk-ant").doesNotContain("IllegalStateException");
    }

    @Test
    void unknownPath_returns404NotFound() throws Exception {
        mockMvc.perform(get("/api/interview/nope"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void wrongMethod_returns405_notInternalError() throws Exception {
        mockMvc.perform(get("/api/interview/start"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }
}
