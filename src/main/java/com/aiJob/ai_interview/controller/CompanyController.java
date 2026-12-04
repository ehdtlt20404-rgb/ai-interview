package com.aiJob.ai_interview.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.catalog.CompanyCatalog;
import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyResponse;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.exception.InvalidQueryException;

/** 회사 카탈로그 조회 (읽기 전용, LLM 호출 없음) */
@RestController
@RequestMapping("/api/companies")
public class CompanyController {

    private final CompanyCatalog catalog;

    public CompanyController(CompanyCatalog catalog) {
        this.catalog = catalog;
    }

    /** 목록. region·domain·tier 필터 선택 (없는 지역이면 INVALID_INPUT 400) */
    @GetMapping
    public List<CompanyResponse> list(@RequestParam(name = "region", required = false) String region,
                                      @RequestParam(name = "domain", required = false) CompanyDomain domain,
                                      @RequestParam(name = "tier", required = false) CompanyTier tier) {
        if (region != null && catalog.findRegion(region).isEmpty()) {
            throw new InvalidQueryException("없는 지역입니다: " + region);
        }
        return catalog.find(region, domain, tier).stream().map(CompanyResponse::of).toList();
    }

    /** 단건. 없으면 COMPANY_NOT_FOUND 404 */
    @GetMapping("/{id}")
    public CompanyResponse get(@PathVariable("id") String id) {
        return CompanyResponse.of(catalog.get(id));
    }
}
