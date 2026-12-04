package com.aiJob.ai_interview.llm;

import com.aiJob.ai_interview.domain.LlmCallLog;
import com.aiJob.ai_interview.exception.LlmException;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * AnthropicLlmClient를 감싸 호출마다 llm_call_log에 1건 저장한다 (성공·실패 모두).
 * [LLM] 로그 줄은 AnthropicLlmClient가 그대로 남긴다.
 */
@Primary
@Component
public class RecordingLlmClient implements LlmClient {

    private final AnthropicLlmClient delegate;
    private final LlmCallLogRecorder recorder;

    public RecordingLlmClient(AnthropicLlmClient delegate, LlmCallLogRecorder recorder) {
        this.delegate = delegate;
        this.recorder = recorder;
    }

    @Override
    public LlmResult call(String op, String model, int maxTokens, String system, String user, int retry) {
        long startNs = System.nanoTime();
        String interviewId = LlmCallContext.currentInterviewId();
        LlmResult result;
        try {
            result = delegate.call(op, model, maxTokens, system, user, retry);
        } catch (LlmException e) {
            recorder.record(LlmCallLog.of(interviewId, op, model, 0, 0, maxTokens,
                    (int) ((System.nanoTime() - startNs) / 1_000_000), retry, false, false));
            throw e;
        }
        recorder.record(LlmCallLog.of(interviewId, op, model, result.inputTokens(), result.outputTokens(),
                maxTokens, (int) result.elapsedMs(), retry, true, result.truncated()));
        return result;
    }
}
