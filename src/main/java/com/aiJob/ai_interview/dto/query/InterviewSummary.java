package com.aiJob.ai_interview.dto.query;

import java.time.LocalDateTime;

import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;

/**
 * 면접 목록 1행. resume·답변 본문은 넣지 않는다 (JPQL 생성자 프로젝션으로 해당 컬럼을 읽지도 않음).
 * domain·regionId는 DB 컬럼이 아니라 companyId로 카탈로그에서 채운다 (빠른 모드 면접은 null).
 */
public record InterviewSummary(
        String id,
        CompanyTier companyTier,
        String companyName,
        Career career,
        String role,
        InterviewStatus status,
        Integer total,
        Boolean pass,
        LocalDateTime createdAt,
        String companyId,
        CompanyDomain domain,
        String regionId
) {
    /** JPQL 프로젝션용 (domain·regionId는 나중에 withCompany로 채운다) */
    public InterviewSummary(String id, CompanyTier companyTier, String companyName, Career career, String role,
                            InterviewStatus status, Integer total, Boolean pass, LocalDateTime createdAt,
                            String companyId) {
        this(id, companyTier, companyName, career, role, status, total, pass, createdAt, companyId, null, null);
    }

    public InterviewSummary withCompany(CompanyDomain domain, String regionId) {
        return new InterviewSummary(id, companyTier, companyName, career, role, status, total, pass, createdAt,
                companyId, domain, regionId);
    }
}
