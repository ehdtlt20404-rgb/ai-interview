package com.aiJob.ai_interview.dto;

/** 지원 회사 유형. 질문 비율·깊이와 평가 기준은 prompts/{jobFamily}/tier/{name()}.md 를 따른다. */
public enum CompanyTier {
    STARTUP("스타트업"),
    SME("중소기업"),
    SI("SI/SM"),
    MID("중견기업"),
    LARGE("대기업·IT대기업");

    private final String label;

    CompanyTier(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
