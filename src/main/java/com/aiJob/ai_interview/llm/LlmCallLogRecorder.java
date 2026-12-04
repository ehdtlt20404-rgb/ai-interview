package com.aiJob.ai_interview.llm;

import com.aiJob.ai_interview.domain.LlmCallLog;
import com.aiJob.ai_interview.repository.LlmCallLogRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** llm_call_log 저장. 저장 실패는 본 요청을 실패시키지 않는다 (WARN 1줄 후 무시). */
@Component
public class LlmCallLogRecorder {

    private static final Logger log = LoggerFactory.getLogger(LlmCallLogRecorder.class);

    private final LlmCallLogRepository repository;

    public LlmCallLogRecorder(LlmCallLogRepository repository) {
        this.repository = repository;
    }

    public void record(LlmCallLog callLog) {
        try {
            repository.save(callLog);
        } catch (RuntimeException e) {
            log.warn("[LLM-LOG] save failed op={} cause={}", callLog.getOp(), e.getClass().getSimpleName());
        }
    }
}
