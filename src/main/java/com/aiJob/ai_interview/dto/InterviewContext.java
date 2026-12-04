package com.aiJob.ai_interview.dto;

import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * 면접 설정. POST /api/interviews 요청 본문이며, 이후에는 DB에 저장된 값으로 다시 만든다.
 *
 * @param jobFamily         직군 (생략 시 IT)
 * @param companyTier       지원 회사 유형. 질문 깊이는 companyTier × career로 정한다
 * @param level             면접관 말투 (NORMAL/STRICT/PRESSURE). 질문 깊이·평가 기준에는 영향 없음
 * @param skills            직군 공통 역량 키워드 1~10개 (IT는 기술 스택). 기술 질문 범위를 제한한다
 * @param companyName       지원 회사명 (선택, 지원동기 질문에 사용)
 * @param includeAiQuestion AI 활용 질문 1개 포함 여부 (생략 시 true)
 */
public record InterviewContext(
        @NotBlank @Size(max = 50) String role,
        JobFamily jobFamily,
        @NotNull CompanyTier companyTier,
        @NotNull Career career,
        @NotNull InterviewType type,
        @NotNull Level level,
        @Min(3) @Max(10) int count,
        @NotNull @Size(min = 1, max = 10) List<@NotBlank @Size(max = 30) String> skills,
        @Size(max = 30) String companyName,
        Boolean includeAiQuestion,
        @Size(max = 2000) String resume
) {
    public InterviewContext {
        jobFamily = jobFamily == null ? JobFamily.IT : jobFamily;
        includeAiQuestion = includeAiQuestion == null ? Boolean.TRUE : includeAiQuestion;
        skills = skills == null ? null : skills.stream().map(s -> s == null ? null : s.strip()).toList();
        companyName = companyName == null || companyName.isBlank() ? null : companyName.strip();
    }

    public boolean aiQuestionEnabled() {
        return Boolean.TRUE.equals(includeAiQuestion);
    }
}
