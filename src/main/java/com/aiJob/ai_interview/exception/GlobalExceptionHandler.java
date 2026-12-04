package com.aiJob.ai_interview.exception;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import com.aiJob.ai_interview.dto.ErrorResponse;

import jakarta.servlet.http.HttpServletRequest;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    static final String INVALID_INPUT = "INVALID_INPUT";
    static final String INTERNAL_ERROR = "INTERNAL_ERROR";
    static final String NOT_FOUND = "NOT_FOUND";
    static final int CAUSE_SUMMARY_LENGTH = 200;

    // ===== 400 =====

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException e, HttpServletRequest req) {
        FieldError fe = e.getBindingResult().getFieldError();
        String message = fe != null
                ? fe.getField() + ": " + fe.getDefaultMessage()
                : "요청 값이 올바르지 않습니다";
        log.debug("[ERR] code={} path={} cause={}", INVALID_INPUT, req.getRequestURI(), message);
        return ResponseEntity.badRequest().body(new ErrorResponse(INVALID_INPUT, message));
    }

    /** JSON 깨짐, enum 오타, 타입 불일치 등 */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleNotReadable(HttpMessageNotReadableException e, HttpServletRequest req) {
        log.debug("[ERR] code={} path={} cause={}", INVALID_INPUT, req.getRequestURI(), summarize(e));
        return ResponseEntity.badRequest().body(new ErrorResponse(INVALID_INPUT, "요청 형식이 올바르지 않습니다"));
    }

    /** 조회 파라미터 범위 오류. 메시지는 서버가 만든 고정 문구라 그대로 응답한다 */
    @ExceptionHandler(InvalidQueryException.class)
    public ResponseEntity<ErrorResponse> handleInvalidQuery(InvalidQueryException e, HttpServletRequest req) {
        log.debug("[ERR] code={} path={} cause={}", INVALID_INPUT, req.getRequestURI(), e.getMessage());
        return ResponseEntity.badRequest().body(new ErrorResponse(INVALID_INPUT, e.getMessage()));
    }

    /** 쿼리 파라미터 타입 불일치 (tier=XXX, size=abc 등) */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException e,
                                                            HttpServletRequest req) {
        log.debug("[ERR] code={} path={} cause={}", INVALID_INPUT, req.getRequestURI(), summarize(e));
        return ResponseEntity.badRequest().body(new ErrorResponse(INVALID_INPUT, e.getName() + ": 값이 올바르지 않습니다"));
    }

    // ===== 면접 상태 (404 / 409) =====

    static final String INTERVIEW_NOT_FOUND = "INTERVIEW_NOT_FOUND";
    static final String QUESTION_NOT_FOUND = "QUESTION_NOT_FOUND";
    static final String ALREADY_ANSWERED = "ALREADY_ANSWERED";
    static final String INTERVIEW_NOT_IN_PROGRESS = "INTERVIEW_NOT_IN_PROGRESS";
    static final String INTERVIEW_INCOMPLETE = "INTERVIEW_INCOMPLETE";
    static final String INTERVIEW_ALREADY_FINISHED = "INTERVIEW_ALREADY_FINISHED";
    static final String INTERVIEW_NOT_FINISHED = "INTERVIEW_NOT_FINISHED";
    static final String CONCURRENT_UPDATE = "CONCURRENT_UPDATE";
    static final String COMPANY_NOT_FOUND = "COMPANY_NOT_FOUND";

    @ExceptionHandler(CompanyNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleCompanyNotFound(CompanyNotFoundException e, HttpServletRequest req) {
        return clientError(HttpStatus.NOT_FOUND, COMPANY_NOT_FOUND, "회사를 찾을 수 없습니다", e, req);
    }

    @ExceptionHandler(InterviewNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleInterviewNotFound(InterviewNotFoundException e, HttpServletRequest req) {
        return clientError(HttpStatus.NOT_FOUND, INTERVIEW_NOT_FOUND, "면접을 찾을 수 없습니다", e, req);
    }

    @ExceptionHandler(QuestionNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleQuestionNotFound(QuestionNotFoundException e, HttpServletRequest req) {
        return clientError(HttpStatus.NOT_FOUND, QUESTION_NOT_FOUND, "질문을 찾을 수 없습니다", e, req);
    }

    @ExceptionHandler(AlreadyAnsweredException.class)
    public ResponseEntity<ErrorResponse> handleAlreadyAnswered(AlreadyAnsweredException e, HttpServletRequest req) {
        return clientError(HttpStatus.CONFLICT, ALREADY_ANSWERED, "이미 답변한 질문입니다", e, req);
    }

    @ExceptionHandler(InterviewNotInProgressException.class)
    public ResponseEntity<ErrorResponse> handleNotInProgress(InterviewNotInProgressException e, HttpServletRequest req) {
        return clientError(HttpStatus.CONFLICT, INTERVIEW_NOT_IN_PROGRESS, "진행 중인 면접이 아닙니다", e, req);
    }

    @ExceptionHandler(InterviewIncompleteException.class)
    public ResponseEntity<ErrorResponse> handleIncomplete(InterviewIncompleteException e, HttpServletRequest req) {
        return clientError(HttpStatus.CONFLICT, INTERVIEW_INCOMPLETE, "답변하지 않은 질문이 있습니다", e, req);
    }

    /** 상태 확인 결과 이미 평가 중(timeout 이내)이거나 완료됨 */
    @ExceptionHandler(InterviewAlreadyFinishedException.class)
    public ResponseEntity<ErrorResponse> handleAlreadyFinished(InterviewAlreadyFinishedException e,
                                                               HttpServletRequest req) {
        return clientError(HttpStatus.CONFLICT, INTERVIEW_ALREADY_FINISHED, "이미 평가 중이거나 완료된 면접입니다", e, req);
    }

    @ExceptionHandler(InterviewNotFinishedException.class)
    public ResponseEntity<ErrorResponse> handleNotFinished(InterviewNotFinishedException e, HttpServletRequest req) {
        return clientError(HttpStatus.CONFLICT, INTERVIEW_NOT_FINISHED, "평가가 완료된 면접이 아닙니다", e, req);
    }

    /** 같은 면접에 대한 동시 요청으로 version 충돌 (요청 종류와 무관) */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ResponseEntity<ErrorResponse> handleConcurrentUpdate(OptimisticLockingFailureException e,
                                                                HttpServletRequest req) {
        return clientError(HttpStatus.CONFLICT, CONCURRENT_UPDATE, "다른 요청과 충돌했습니다. 다시 시도해 주세요", e, req);
    }

    /** 4xx 공통: 고정 문구로 응답, 로그는 INFO 1줄 (스택 없음) */
    private static ResponseEntity<ErrorResponse> clientError(HttpStatus status, String code, String message,
                                                             Exception e, HttpServletRequest req) {
        log.info("[ERR] code={} path={} cause={}", code, req.getRequestURI(), summarize(e));
        return ResponseEntity.status(status).body(new ErrorResponse(code, message));
    }

    // ===== LLM =====

    @ExceptionHandler(LlmException.class)
    public ResponseEntity<ErrorResponse> handleLlm(LlmException e, HttpServletRequest req) {
        String code = e.getType().name();
        HttpStatus status;
        String message;
        switch (e.getType()) {
            case LLM_PARSE_ERROR -> {
                status = HttpStatus.BAD_GATEWAY;
                message = "AI 응답을 처리하지 못했습니다. 다시 시도해 주세요";
            }
            case LLM_RATE_LIMITED -> {
                status = HttpStatus.SERVICE_UNAVAILABLE;
                message = "요청이 많습니다. 잠시 후 다시 시도해 주세요";
            }
            default -> {
                status = HttpStatus.BAD_GATEWAY;
                message = "AI 서비스 호출에 실패했습니다";
            }
        }
        // 스택트레이스 없이 1줄
        log.warn("[ERR] code={} path={} cause={}", code, req.getRequestURI(), summarize(e));
        return ResponseEntity.status(status).body(new ErrorResponse(code, message));
    }

    // ===== 그 외 =====

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleUnexpected(Exception e, HttpServletRequest req) {
        // 404/405/415 등 Spring MVC가 상태 코드를 가진 클라이언트 오류는 500으로 바꾸지 않는다
        if (e instanceof org.springframework.web.ErrorResponse er && er.getStatusCode().is4xxClientError()) {
            HttpStatusCode status = er.getStatusCode();
            boolean notFound = status.value() == HttpStatus.NOT_FOUND.value();
            String code = notFound ? NOT_FOUND : INVALID_INPUT;
            String message = notFound ? "요청한 경로를 찾을 수 없습니다" : "요청 형식이 올바르지 않습니다";
            log.debug("[ERR] code={} path={} cause={}", code, req.getRequestURI(), summarize(e));
            return ResponseEntity.status(status).body(new ErrorResponse(code, message));
        }
        log.error("[ERR] code={} path={}", INTERNAL_ERROR, req.getRequestURI(), e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(new ErrorResponse(INTERNAL_ERROR, "서버 오류가 발생했습니다"));
    }

    /** 로그용 원인 요약: 예외 메시지 + 근본 원인, 개행 제거, 200자 제한 */
    static String summarize(Throwable e) {
        Throwable root = e;
        while (root.getCause() != null && root.getCause() != root) {
            root = root.getCause();
        }
        String s = e.getClass().getSimpleName() + ": " + e.getMessage();
        if (root != e) {
            s += " <- " + root.getClass().getSimpleName() + ": " + root.getMessage();
        }
        s = s.replaceAll("\s+", " ").strip();
        return s.length() > CAUSE_SUMMARY_LENGTH ? s.substring(0, CAUSE_SUMMARY_LENGTH) + "..." : s;
    }
}
