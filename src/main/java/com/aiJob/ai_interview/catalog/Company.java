package com.aiJob.ai_interview.catalog;

import java.util.List;

import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;

/**
 * 가상 회사 1곳의 채용공고 (companies/IT/{regionId}.json 1행).
 *
 * @param id             kebab-case 영문 id ({region}-{domain}-{tier}-{n}, 예전 26곳은 web-backend-sme 등 그대로)
 * @param role           모집 직무
 * @param requiredSkills 필수 스택 3~5개
 * @param requirements   필수 요건 문장 3~4개
 * @param preferred      우대 사항 2~3개
 * @param description    회사 소개 1~2문장
 * @param regionId       소속 지역 (regions.json id)
 */
public record Company(
        String id,
        String name,
        CompanyDomain domain,
        CompanyTier tier,
        String role,
        List<String> requiredSkills,
        List<String> requirements,
        List<String> preferred,
        String description,
        String regionId
) {
    /** 지역 없이 만드는 테스트용 */
    public Company(String id, String name, CompanyDomain domain, CompanyTier tier, String role,
                   List<String> requiredSkills, List<String> requirements, List<String> preferred,
                   String description) {
        this(id, name, domain, tier, role, requiredSkills, requirements, preferred, description, null);
    }
}
