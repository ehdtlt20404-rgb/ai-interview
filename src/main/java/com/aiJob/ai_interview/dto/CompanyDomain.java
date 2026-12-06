package com.aiJob.ai_interview.dto;

/**
 * IT 회사 분야. 회사 카탈로그(companies/IT/*.json)와 마을 지구를 나누는 기준.
 * 분야마다 질문 가이드 prompts/{jobFamily}/domains/{name()}.md 가 있어야 한다 (없으면 기동 실패)
 */
public enum CompanyDomain {
    WEB_BACKEND("웹 백엔드"),
    WEB_FRONTEND("웹 프론트엔드"),
    DATA_AI("데이터·AI"),
    EMBEDDED("임베디드·시스템"),
    GAME("게임"),
    MOBILE("모바일"),
    INFRA("인프라·DevOps"),
    SECURITY("보안"),
    QA("QA·테스트"),
    DATA_ENG("데이터 엔지니어링");

    private final String label;

    CompanyDomain(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
