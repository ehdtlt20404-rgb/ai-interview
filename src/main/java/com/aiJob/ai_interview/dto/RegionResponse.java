package com.aiJob.ai_interview.dto;

import java.util.Arrays;
import java.util.Comparator;
import java.util.List;

import com.aiJob.ai_interview.catalog.Company;
import com.aiJob.ai_interview.catalog.Region;

/**
 * 월드맵 지역 카드: 지역 정보 + 회사 수.
 *
 * @param tierCounts   규모별 회사 수 (5개 규모 모두, 0 포함, 작은 회사부터)
 * @param domainCounts 분야별 회사 수 (있는 분야만, 많은 순)
 */
public record RegionResponse(
        String id,
        String name,
        String description,
        List<CompanyDomain> specialty,
        List<String> specialtyLabels,
        long mapSeed,
        Region.Pin pin,
        Region.Center center,
        int companyCount,
        List<TierCount> tierCounts,
        List<DomainCount> domainCounts
) {
    public record TierCount(CompanyTier tier, String label, int count) {
    }

    public record DomainCount(CompanyDomain domain, String label, int count) {
    }

    public static RegionResponse of(Region r, List<Company> companies) {
        List<TierCount> tiers = Arrays.stream(CompanyTier.values())
                .map(t -> new TierCount(t, t.label(), (int) companies.stream().filter(c -> c.tier() == t).count()))
                .toList();
        List<DomainCount> domains = Arrays.stream(CompanyDomain.values())
                .map(d -> new DomainCount(d, d.label(), (int) companies.stream().filter(c -> c.domain() == d).count()))
                .filter(d -> d.count() > 0)
                .sorted(Comparator.comparingInt(DomainCount::count).reversed())
                .toList();
        return new RegionResponse(r.id(), r.name(), r.description(), r.specialty(),
                r.specialty().stream().map(CompanyDomain::label).toList(), r.mapSeed(), r.pin(), r.center(), companies.size(),
                tiers, domains);
    }
}
