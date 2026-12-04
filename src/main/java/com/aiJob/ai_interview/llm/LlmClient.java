package com.aiJob.ai_interview.llm;

public interface LlmClient {

    /**
     * @param op     로그용 작업 이름 (start | answer | finish)
     * @param model  호출할 모델 ID
     * @param system system 프롬프트
     * @param user   user 메시지
     */
    default LlmResult call(String op, String model, String system, String user) {
        return call(op, model, system, user, 0);
    }

    /**
     * 재시도 여부를 로그에 남기기 위한 오버로드. retry는 0(최초) 또는 1(재시도).
     */
    LlmResult call(String op, String model, String system, String user, int retry);
}
