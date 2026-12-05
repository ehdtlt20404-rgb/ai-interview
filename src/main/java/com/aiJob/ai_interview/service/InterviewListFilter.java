package com.aiJob.ai_interview.service;

import java.time.LocalDate;

import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;

/**
 * 관리자 면접 목록 필터 (모두 선택, null = 거르지 않음).
 * domain·region·companyId는 카탈로그 회사로 본 면접만 (빠른 모드 면접 제외). from~to는 생성일 기준, 양끝 포함
 */
public record InterviewListFilter(CompanyTier tier, Boolean pass, CompanyDomain domain, String region,
                                  String companyId, LocalDate from, LocalDate to) {

    public static InterviewListFilter none() {
        return new InterviewListFilter(null, null, null, null, null, null, null);
    }
}
