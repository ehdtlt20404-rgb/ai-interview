package com.aiJob.ai_interview.llm;

import java.util.function.Supplier;

/** 현재 스레드의 LLM 호출이 어느 면접에 속하는지 llm_call_log에 남기기 위한 컨텍스트. */
public final class LlmCallContext {

    private static final ThreadLocal<String> INTERVIEW_ID = new ThreadLocal<>();

    private LlmCallContext() {
    }

    public static <T> T withInterview(String interviewId, Supplier<T> action) {
        String previous = INTERVIEW_ID.get();
        INTERVIEW_ID.set(interviewId);
        try {
            return action.get();
        } finally {
            if (previous == null) {
                INTERVIEW_ID.remove();
            } else {
                INTERVIEW_ID.set(previous);
            }
        }
    }

    /** 컨텍스트 밖이면 null */
    public static String currentInterviewId() {
        return INTERVIEW_ID.get();
    }
}
