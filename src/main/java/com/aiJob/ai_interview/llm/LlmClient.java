package com.aiJob.ai_interview.llm;

public interface LlmClient {

    /**
     * @param op        로그용 작업 이름 (start | answer | finish)
     * @param model     호출할 모델 ID
     * @param maxTokens 응답 최대 토큰 (start/answer: max-tokens, finish: eval-max-tokens)
     * @param system    system 프롬프트
     * @param user      user 메시지
     * @param retry     0(최초) 또는 1(재시도). 로그용
     */
    LlmResult call(String op, String model, int maxTokens, String system, String user, int retry);

    default LlmResult call(String op, String model, int maxTokens, String system, String user) {
        return call(op, model, maxTokens, system, user, 0);
    }
}
