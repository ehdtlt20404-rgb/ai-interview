package com.aiJob.ai_interview.dto.query;

import java.time.LocalDateTime;

import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyTier;

/** 면접 목록 1행. resume·답변 본문은 넣지 않는다 (JPQL 생성자 프로젝션으로 해당 컬럼을 읽지도 않음). */
public record InterviewSummary(
        String id,
        CompanyTier companyTier,
        String companyName,
        Career career,
        String role,
        InterviewStatus status,
        Integer total,
        Boolean pass,
        LocalDateTime createdAt
) {
}
