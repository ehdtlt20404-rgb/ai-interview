package com.aiJob.ai_interview.dto;

/**
 * 직군. 프롬프트는 src/main/resources/prompts/{name()}/ 에서 읽는다.
 * 새 직군 추가 = 여기에 값 1개 + prompts/{직군}/ 폴더 추가 (코드 수정 없음).
 */
public enum JobFamily {
    IT("IT 개발");

    private final String label;

    JobFamily(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
