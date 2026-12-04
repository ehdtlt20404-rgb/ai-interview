package com.aiJob.ai_interview.dto;

import java.util.List;

import com.aiJob.ai_interview.catalog.Company;

/** 채용공고 카드 표시용 회사 정보 */
public record CompanyResponse(
        String id,
        String name,
        CompanyDomain domain,
        String domainLabel,
        CompanyTier tier,
        String tierLabel,
        String role,
        List<String> requiredSkills,
        List<String> requirements,
        List<String> preferred,
        String description,
        String regionId
) {
    public static CompanyResponse of(Company c) {
        return new CompanyResponse(c.id(), c.name(), c.domain(), c.domain().label(), c.tier(), c.tier().label(),
                c.role(), c.requiredSkills(), c.requirements(), c.preferred(), c.description(), c.regionId());
    }
}
