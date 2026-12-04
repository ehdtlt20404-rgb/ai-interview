package com.aiJob.ai_interview.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.catalog.CompanyCatalog;
import com.aiJob.ai_interview.dto.RegionResponse;

/** 지역 목록 + 지역별 회사 수 (읽기 전용, LLM 호출 없음) */
@RestController
@RequestMapping("/api/regions")
public class RegionController {

    private final CompanyCatalog catalog;

    public RegionController(CompanyCatalog catalog) {
        this.catalog = catalog;
    }

    @GetMapping
    public List<RegionResponse> list() {
        return catalog.regions().stream()
                .map(r -> RegionResponse.of(r, catalog.find(r.id(), null, null)))
                .toList();
    }
}
