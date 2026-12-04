package com.aiJob.ai_interview.domain;

/**
 * 답변 수준 (LLM 분류, 기준은 prompts/{jobFamily}/answer-level.md).
 * L0 무응답·회피 / L1 용어·일반론 / L2 대략적 설명·구체성 부족 / L3 정확한 원리·사례+행동+결과 / L4 실무 근거·트레이드오프·배운 점
 */
public enum AnswerLevel {
    L0, L1, L2, L3, L4;

    /** "L2", " l2 " → L2. 허용 외 값이면 null */
    public static AnswerLevel parse(String value) {
        if (value == null) {
            return null;
        }
        String v = value.strip().toUpperCase();
        for (AnswerLevel level : values()) {
            if (level.name().equals(v)) {
                return level;
            }
        }
        return null;
    }
}
