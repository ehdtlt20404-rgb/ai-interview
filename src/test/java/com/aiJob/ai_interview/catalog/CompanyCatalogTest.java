package com.aiJob.ai_interview.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.exception.CompanyNotFoundException;

class CompanyCatalogTest {

    private final CompanyCatalog catalog = new CompanyCatalog();

    private static Company company(String id) {
        return new Company(id, "회사" + id, CompanyDomain.GAME, CompanyTier.SME, "직무",
                List.of("C#", "Unity", "자료구조"), List.of("요건1", "요건2", "요건3"), List.of("우대1", "우대2"), "소개");
    }

    @Test
    void catalogLoadsTwentySixCompanies() {
        assertThat(catalog.size()).isEqualTo(26);
        // 7개 분야마다 SME·MID·LARGE가 하나씩
        for (CompanyDomain domain : CompanyDomain.values()) {
            for (CompanyTier tier : List.of(CompanyTier.SME, CompanyTier.MID, CompanyTier.LARGE)) {
                assertThat(catalog.find(domain, tier)).as(domain + " " + tier).hasSize(1);
            }
        }
        assertThat(catalog.find(null, CompanyTier.STARTUP)).extracting(Company::name)
                .containsExactly("런치패드", "프롬프트하우스", "스프라우트앱");
        assertThat(catalog.find(null, CompanyTier.SI)).extracting(Company::name)
                .containsExactly("누리정보기술", "한결시스템즈");
        assertThat(catalog.get("embedded-sme").name()).isEqualTo("칩앤보드");
        assertThat(catalog.get("embedded-sme").requiredSkills()).contains("C", "C++");
    }

    @Test
    void catalogRejectsDuplicateId() {
        assertThatThrownBy(() -> new CompanyCatalog(List.of(company("a-sme"), company("a-sme"))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("중복");
    }

    @Test
    void catalogRejectsInvalidFields() {
        Company base = company("game-x");
        List<Company> bad = new ArrayList<>(Arrays.asList(
                new Company("Game_X", base.name(), base.domain(), base.tier(), base.role(), base.requiredSkills(),
                        base.requirements(), base.preferred(), base.description()),
                new Company("game-x", " ", base.domain(), base.tier(), base.role(), base.requiredSkills(),
                        base.requirements(), base.preferred(), base.description()),
                new Company("game-x", base.name(), null, base.tier(), base.role(), base.requiredSkills(),
                        base.requirements(), base.preferred(), base.description()),
                new Company("game-x", base.name(), base.domain(), null, base.role(), base.requiredSkills(),
                        base.requirements(), base.preferred(), base.description()),
                new Company("game-x", base.name(), base.domain(), base.tier(), base.role(), List.of("C#", "Unity"),
                        base.requirements(), base.preferred(), base.description())));
        for (Company c : bad) {
            assertThatThrownBy(() -> new CompanyCatalog(List.of(c))).isInstanceOf(IllegalStateException.class);
        }
        // JSON 파일이 없거나 enum 값이 잘못되면 읽기 단계에서 실패한다
        assertThatThrownBy(() -> CompanyCatalog.load("companies/missing.json"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void getThrowsNotFoundForUnknownId() {
        assertThatThrownBy(() -> catalog.get("nope")).isInstanceOf(CompanyNotFoundException.class);
        assertThat(catalog.domainOf(null)).isNull();
        assertThat(catalog.idsOf(CompanyDomain.EMBEDDED))
                .containsExactly("embedded-sme", "embedded-mid", "embedded-large");
    }

    @Test
    void skillMatchIgnoresCaseAndAllowsWordPrefix() {
        assertThat(CompanyCatalog.matchedSkills(List.of("Java", "Spring", "C", "SQL"),
                List.of("java", "Spring Boot", "C++", "MySQL")))
                .containsExactly("Java", "Spring");
        assertThat(CompanyCatalog.matchedSkills(List.of("C"), List.of("C#"))).isEmpty();
    }
}
