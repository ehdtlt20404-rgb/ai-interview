package com.aiJob.ai_interview.catalog;

import java.util.List;

import com.aiJob.ai_interview.dto.CompanyDomain;

/**
 * 지역 1곳 (companies/regions.json 1행). 회사는 companies/IT/{id}.json.
 *
 * @param specialty    특화 분야 (비중 큰 순)
 * @param companyCount 지역 파일에 있어야 하는 회사 수 (카탈로그가 검증)
 * @param mapSeed      지역 마을 배치 시드 (프론트 buildRegionLayout)
 * @param pin          월드맵 핀 위치 (지도 크기 대비 %)
 */
public record Region(
        String id,
        String name,
        String description,
        List<CompanyDomain> specialty,
        int companyCount,
        long mapSeed,
        Pin pin
) {
    public record Pin(double x, double y) {
    }
}
