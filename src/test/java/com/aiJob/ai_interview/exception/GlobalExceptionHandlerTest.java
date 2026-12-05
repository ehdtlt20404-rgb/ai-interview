package com.aiJob.ai_interview.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

import com.aiJob.ai_interview.security.JsonErrorWriter;
import com.aiJob.ai_interview.security.SecurityConfig;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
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
import com.aiJob.ai_interview.dto.SubmitAnswerRequest;
import com.aiJob.ai_interview.service.InterviewService;

@WebMvcTest(InterviewController.class)
// 실제 보안 설정(공개 API는 CSRF·로그인 없음)으로 슬라이스 테스트
@Import({SecurityConfig.class, JsonErrorWriter.class})
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class GlobalExceptionHandlerTest {

    private static final String VALID_START =
            "{\"role\":\"백엔드\",\"companyTier\":\"SME\",\"skills\":[\"Java\",\"Spring MVC\"],\"includeAiQuestion\":false,\"career\":\"Y1_3\",\"type\":\"TECH\",\"level\":\"NORMAL\",\"count\":3}";
    private static final String VALID_ANSWER = "{\"questionId\":\"q1\",\"answer\":\"답변입니다\"}";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private InterviewService interviewService;

    @MockitoBean
    private com.aiJob.ai_interview.service.InterviewQueryService interviewQueryService;

    private ResultActions postStart(String body) throws Exception {
        return mockMvc.perform(post("/api/interviews")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void invalidInput_returnsErrorResponseFormat() throws Exception {
        postStart(VALID_START.replace("\"백엔드\"", "\"  \""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("role: ")))
                .andExpect(jsonPath("$.timestamp").doesNotExist());
    }

    @Test
    void malformedJson_returns400InvalidInput() throws Exception {
        postStart("{\"role\":")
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
        assertThat(output.getOut()).contains("[ERR] code=LLM_PARSE_ERROR path=/api/interviews cause=");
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
        assertThat(out).containsPattern("WARN .*\\[ERR] code=LLM_API_ERROR path=/api/interviews cause=.*status=401");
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
        mockMvc.perform(get("/api/nope"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void wrongMethod_returns405_notInternalError() throws Exception {
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/interviews"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    // ===== 면접 상태 404 / 409 =====

    private ResultActions postAnswer() throws Exception {
        return mockMvc.perform(post("/api/interviews/iv-1/answers")
                .contentType(MediaType.APPLICATION_JSON)
                .content(VALID_ANSWER));
    }

    private void answerThrows(RuntimeException e) {
        when(interviewService.answer(anyString(), any(SubmitAnswerRequest.class))).thenThrow(e);
    }

    @Test
    void interviewNotFound_returns404() throws Exception {
        answerThrows(new InterviewNotFoundException("x"));
        postAnswer().andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("INTERVIEW_NOT_FOUND"));
    }

    @Test
    void questionNotFound_returns404() throws Exception {
        answerThrows(new QuestionNotFoundException("x"));
        postAnswer().andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("QUESTION_NOT_FOUND"));
    }

    @Test
    void alreadyAnswered_returns409() throws Exception {
        answerThrows(new AlreadyAnsweredException("x"));
        postAnswer().andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_ANSWERED"));
    }

    @Test
    void notInProgress_returns409() throws Exception {
        answerThrows(new InterviewNotInProgressException("x"));
        postAnswer().andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_NOT_IN_PROGRESS"));
    }

    @Test
    void incomplete_returns409() throws Exception {
        when(interviewService.finish(anyString())).thenThrow(new InterviewIncompleteException("x"));
        mockMvc.perform(post("/api/interviews/iv-1/finish"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_INCOMPLETE"))
                .andExpect(jsonPath("$.message").value("답변하지 않은 질문이 있습니다"));
    }

    @Test
    void alreadyFinished_returns409() throws Exception {
        when(interviewService.finish(anyString())).thenThrow(new InterviewAlreadyFinishedException("x"));
        mockMvc.perform(post("/api/interviews/iv-1/finish"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INTERVIEW_ALREADY_FINISHED"));
    }

    @Test
    void optimisticLock_returns409ConcurrentUpdate() throws Exception {
        when(interviewService.finish(anyString()))
                .thenThrow(new ObjectOptimisticLockingFailureException("Interview", "iv-1"));
        mockMvc.perform(post("/api/interviews/iv-1/finish"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONCURRENT_UPDATE"))
                .andExpect(jsonPath("$.message").value("다른 요청과 충돌했습니다. 다시 시도해 주세요"));
    }
}
