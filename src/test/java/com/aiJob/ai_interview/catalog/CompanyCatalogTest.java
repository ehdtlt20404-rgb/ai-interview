package com.aiJob.ai_interview.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.exception.CompanyNotFoundException;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

class CompanyCatalogTest {

    private final CompanyCatalog catalog = new CompanyCatalog();

    private static Company company(String id) {
        return new Company(id, "회사" + id, CompanyDomain.GAME, CompanyTier.SME, "직무",
                List.of("C#", "Unity", "자료구조"), List.of("요건1", "요건2", "요건3"), List.of("우대1", "우대2"), "소개");
    }

    /** 예전 companies/IT.json의 26곳 (기존 면접 기록이 이 id를 들고 있다) */
    private static final List<String> LEGACY_IDS = List.of(
            "web-backend-sme", "web-backend-mid", "web-backend-large",
            "web-frontend-sme", "web-frontend-mid", "web-frontend-large",
            "data-ai-sme", "data-ai-mid", "data-ai-large",
            "embedded-sme", "embedded-mid", "embedded-large",
            "game-sme", "game-mid", "game-large",
            "mobile-sme", "mobile-mid", "mobile-large",
            "infra-sme", "infra-mid", "infra-large",
            "startup-launchpad", "startup-prompthouse", "startup-sproutapp",
            "si-nuri", "si-hangyeol");

    private static Region region(String id, int count) {
        return new Region(id, "지역" + id, "설명", List.of(CompanyDomain.GAME), count, 1L, new Region.Pin(50, 50),
                new Region.Center(127, 37));
    }

    private static Company in(String regionId, String id, String name) {
        Company c = company(id);
        return new Company(c.id(), name, c.domain(), c.tier(), c.role(), c.requiredSkills(), c.requirements(),
                c.preferred(), c.description(), regionId);
    }

    @Test
    void catalogHasFortyFiveToFiftyPerRegion() {
        assertThat(catalog.regions()).extracting(Region::id)
                .containsExactly("pangyo", "gangnam", "guro", "yeouido", "giheung", "daedeok", "busan");
        assertThat(catalog.size()).isEqualTo(382);
        Map<String, Integer> expected = Map.of("pangyo", 55, "gangnam", 55, "guro", 56, "yeouido", 56,
                "giheung", 53, "daedeok", 53, "busan", 54);
        for (Region r : catalog.regions()) {
            List<Company> here = catalog.find(r.id(), null, null);
            assertThat(here).as(r.id()).hasSize(expected.get(r.id()));
            // 5-1i: 지역당 45~50곳 + 6-C 새 분야 6~9곳 → 52~58곳
            assertThat(here.size()).as(r.id()).isBetween(52, 58);
            // 월드맵 지역 영역의 대표 좌표는 대한민국 안
            assertThat(r.center().lon()).as(r.id()).isBetween(124.5, 130.0);
            assertThat(r.center().lat()).as(r.id()).isBetween(33.0, 38.7);
            assertThat(r.companyCount()).isEqualTo(here.size());
            long small = here.stream().filter(c -> c.tier() == CompanyTier.STARTUP || c.tier() == CompanyTier.SME).count();
            long middle = here.stream().filter(c -> c.tier() == CompanyTier.SI || c.tier() == CompanyTier.MID).count();
            long large = here.stream().filter(c -> c.tier() == CompanyTier.LARGE).count();
            // 규모 비율: 작은 회사 50~62% / 중간 25~35% / 대기업 12~20%.
            // 5-1i 추가분은 작은 회사 위주 (대기업 9×8 건물이 들어갈 8칸 길가 줄이 지역마다 6~7개뿐). 구로는 SI 비중이 커서 중간 규모가 더 많다
            if (!r.id().equals("guro")) {
                assertThat(small * 100 / here.size()).as(r.id() + " small %").isBetween(50L, 62L);
                assertThat(middle * 100 / here.size()).as(r.id() + " middle %").isBetween(25L, 35L);
            }
            assertThat(large * 100 / here.size()).as(r.id() + " large %").isBetween(12L, 20L);
            // 특화 1순위 분야가 그 지역에서 가장 많다
            CompanyDomain top = r.specialty().getFirst();
            long topCount = here.stream().filter(c -> c.domain() == top).count();
            for (CompanyDomain d : CompanyDomain.values()) {
                assertThat(here.stream().filter(c -> c.domain() == d).count()).as(r.id() + " " + d).isLessThanOrEqualTo(topCount);
            }
            assertThat(here).allMatch(c -> c.regionId().equals(r.id()));
        }
        assertThat(catalog.find("giheung", CompanyDomain.EMBEDDED, null)).hasSize(23);
        assertThat(catalog.find("pangyo", CompanyDomain.GAME, null)).hasSize(14);
    }

    @Test
    void newDomainsLoadFromCatalog() {
        // 6-C: 보안·QA·데이터 엔지니어링 회사가 지역마다 있고, 분야 이름·필수 스택이 분야에 맞다
        Map<CompanyDomain, List<String>> stackWords = Map.of(
                CompanyDomain.SECURITY, List.of("네트워크", "암호", "OWASP", "로그", "SIEM", "IAM"),
                CompanyDomain.QA, List.of("테스트", "Selenium", "Playwright", "CI", "버그"),
                CompanyDomain.DATA_ENG, List.of("SQL", "Spark", "Airflow", "Kafka"));
        assertThat(CompanyDomain.SECURITY.label()).isEqualTo("보안");
        assertThat(CompanyDomain.QA.label()).isEqualTo("QA·테스트");
        assertThat(CompanyDomain.DATA_ENG.label()).isEqualTo("데이터 엔지니어링");
        int added = 0;
        for (Region r : catalog.regions()) {
            int here = 0;
            for (CompanyDomain d : stackWords.keySet()) {
                List<Company> list = catalog.find(r.id(), d, null);
                assertThat(list).as(r.id() + " " + d).isNotEmpty();
                for (Company c : list) {
                    assertThat(c.id()).startsWith(r.id() + "-" + d.name().toLowerCase().replace('_', '-') + "-");
                    assertThat(c.requiredSkills()).as(c.id())
                            .anyMatch(skill -> stackWords.get(d).stream().anyMatch(skill::contains));
                }
                here += list.size();
            }
            // 지역당 6~9곳
            assertThat(here).as(r.id()).isBetween(6, 9);
            added += here;
        }
        assertThat(added).isEqualTo(51);
        // 여의도(금융)는 보안, 대덕(연구)은 데이터 엔지니어링이 새 분야 중 가장 많다
        assertThat(catalog.find("yeouido", CompanyDomain.SECURITY, null)).hasSize(4);
        assertThat(catalog.find("daedeok", CompanyDomain.DATA_ENG, null)).hasSize(4);
    }

    @Test
    void noRealCompanyNameInCatalog() {
        List<String> blocked = loadBlocked();
        assertThat(blocked).hasSizeGreaterThanOrEqualTo(60);
        assertThat(CompanyCatalog.blockedNames(catalog.find(null, null, null), blocked)).isEmpty();
        // 부분 일치(대소문자 무시)도 걸리고, 걸리면 기동이 막힌다
        List<Company> fake = List.of(in("r", "r-a", "넥슨랩스"), in("r", "r-b", "새솔lg전자"));
        assertThat(CompanyCatalog.blockedNames(fake, blocked)).containsExactly("넥슨랩스", "새솔lg전자");
        assertThatThrownBy(() -> new CompanyCatalog(List.of(region("r", 2)), fake, blocked))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("실존");
    }

    @Test
    void companyNamesUnique() {
        List<String> names = catalog.find(null, null, null).stream().map(Company::name).toList();
        assertThat(names).doesNotHaveDuplicates();
        assertThatThrownBy(() -> new CompanyCatalog(List.of(region("r", 2)),
                List.of(in("r", "r-a", "같은이름"), in("r", "r-b", "같은이름")), List.of()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("이름이 중복");
    }

    @Test
    void legacyCompanyIdsPreserved() throws IOException {
        for (String id : LEGACY_IDS) {
            assertThat(catalog.findById(id)).as(id).isPresent();
        }
        // 5-1g 카탈로그 168개 id가 확장(238개) 뒤에도 모두 그대로 (지역도 같다)
        List<String> previous;
        try (InputStream in = new ClassPathResource("catalog/legacy-company-ids-5-1g.txt").getInputStream()) {
            previous = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).lines()
                    .filter(line -> !line.isBlank() && !line.startsWith("#")).toList();
        }
        assertThat(previous).hasSize(168);
        for (String id : previous) {
            assertThat(catalog.findById(id)).as(id).isPresent();
            if (!LEGACY_IDS.contains(id)) {
                assertThat(id).as(id).startsWith(catalog.regionOf(id) + "-");
            }
        }
        // 5-1h 카탈로그 238개 id도 5-1i 확장(331개) 뒤에 모두 그대로 (이름·지역도 같다)
        List<String> previous51h;
        try (InputStream in = new ClassPathResource("catalog/legacy-company-ids-5-1h.txt").getInputStream()) {
            previous51h = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).lines()
                    .filter(line -> !line.isBlank() && !line.startsWith("#")).toList();
        }
        assertThat(previous51h).hasSize(238).containsAll(previous);
        for (String id : previous51h) {
            assertThat(catalog.findById(id)).as(id).isPresent();
        }
        // 5-1i 카탈로그 331개 id도 6-C 분야 추가(382개) 뒤에 모두 그대로
        List<String> previous51i;
        try (InputStream in = new ClassPathResource("catalog/legacy-company-ids-5-1i.txt").getInputStream()) {
            previous51i = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).lines()
                    .filter(line -> !line.isBlank() && !line.startsWith("#")).toList();
        }
        assertThat(previous51i).hasSize(331).containsAll(previous51h);
        for (String id : previous51i) {
            assertThat(catalog.findById(id)).as(id).isPresent();
        }
        assertThat(catalog.get("embedded-sme").name()).isEqualTo("칩앤보드");
        assertThat(catalog.get("embedded-sme").requiredSkills()).contains("C", "C++");
        assertThat(catalog.get("data-ai-large").name()).isEqualTo("누리AI");
        // 판교(웹·AI·게임), 강남(스타트업), 구로(SI)
        assertThat(catalog.regionOf("web-backend-mid")).isEqualTo("pangyo");
        assertThat(catalog.regionOf("data-ai-sme")).isEqualTo("pangyo");
        assertThat(catalog.regionOf("game-large")).isEqualTo("pangyo");
        assertThat(catalog.regionOf("startup-launchpad")).isEqualTo("gangnam");
        assertThat(catalog.regionOf("si-nuri")).isEqualTo("guro");
        assertThat(catalog.regionOf("si-hangyeol")).isEqualTo("guro");
        // 새 회사 id 형식
        assertThat(catalog.find(null, null, null)).filteredOn(c -> !LEGACY_IDS.contains(c.id()))
                .allMatch(c -> c.id().matches(c.regionId() + "-" + c.domain().name().toLowerCase().replace('_', '-') + "-"
                        + c.tier().name().toLowerCase() + "-\\d+"), "id = {region}-{domain}-{tier}-{n}");
    }

    @Test
    void catalogRejectsBadRegionData() {
        // 없는 지역, 회사 수 불일치, 지역 id 중복
        assertThatThrownBy(() -> new CompanyCatalog(List.of(region("r", 1)), List.of(in("x", "x-a", "가")), List.of()))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("없는 지역");
        assertThatThrownBy(() -> new CompanyCatalog(List.of(region("r", 2)), List.of(in("r", "r-a", "가")), List.of()))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("회사 수");
        assertThatThrownBy(() -> new CompanyCatalog(List.of(region("r", 1), region("r", 0)),
                List.of(in("r", "r-a", "가")), List.of()))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("중복");
    }

    private static List<String> loadBlocked() {
        try (InputStream in = new ClassPathResource(CompanyCatalog.BLOCKED_PATH).getInputStream()) {
            return JsonMapper.builder().build().readValue(in, new TypeReference<List<String>>() {
            });
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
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
        assertThat(catalog.idsOf("guro", CompanyDomain.EMBEDDED)).contains("embedded-sme", "embedded-mid", "embedded-large");
        assertThat(catalog.idsOf(null, CompanyDomain.EMBEDDED)).hasSize(15 + 23 + 13);
        assertThat(catalog.regionOf("nope")).isNull();
    }

    @Test
    void skillMatchIgnoresCaseAndAllowsWordPrefix() {
        assertThat(CompanyCatalog.matchedSkills(List.of("Java", "Spring", "C", "SQL"),
                List.of("java", "Spring Boot", "C++", "MySQL")))
                .containsExactly("Java", "Spring");
        assertThat(CompanyCatalog.matchedSkills(List.of("C"), List.of("C#"))).isEmpty();
    }
}
