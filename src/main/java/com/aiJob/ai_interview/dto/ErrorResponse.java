package com.aiJob.ai_interview.dto;

/** 모든 에러 응답의 공통 형식. message에는 예외 원문·스택·LLM 원문·키를 넣지 않는다. */
public record ErrorResponse(String code, String message) {
}
