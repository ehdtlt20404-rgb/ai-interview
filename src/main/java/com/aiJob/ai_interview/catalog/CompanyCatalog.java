package com.aiJob.ai_interview.catalog;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.exception.CompanyNotFoundException;

import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * 회사 카탈로그. 시작할 때 companies/regions.json과 지역별 companies/IT/{regionId}.json을 읽어 검증하고,
 * 검증에 실패하면 예외로 기동을 막는다. DB 테이블이 아니라 읽기 전용 메모리 목록이다.
 * 데이터는 scripts/generate-companies.mjs로 만들어 커밋한다 (런타임 생성 없음).
 */
@Component
public class CompanyCatalog {

    private static final Logger log = LoggerFactory.getLogger(CompanyCatalog.class);

    static final String REGIONS_PATH = "companies/regions.json";
    static final String REGION_DIR = "companies/IT/";
    static final String BLOCKED_PATH = "companies/blocked-names.json";
    static final Pattern ID_PATTERN = Pattern.compile("[a-z0-9]+(-[a-z0-9]+)*");
    static final int MAX_ID_LENGTH = 50;
    /** interview.company_name 컬럼 길이 */
    static final int MAX_NAME_LENGTH = 30;
    static final int MIN_SKILLS = 3;
    static final int MAX_SKILLS = 5;
    static final int MIN_REQUIREMENTS = 3;
    static final int MAX_REQUIREMENTS = 4;
    static final int MIN_PREFERRED = 2;
    static final int MAX_PREFERRED = 3;

    private static final JsonMapper MAPPER = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .build();

    private final List<Region> regions;
    private final Map<String, Region> regionById;
    private final List<Company> companies;
    private final Map<String, Company> byId;

    public CompanyCatalog() {
        this(loadRegions(), CompanyCatalog::loadRegionCompanies, readJson(BLOCKED_PATH, new TypeReference<List<String>>() {
        }));
    }

    private CompanyCatalog(List<Region> regions, Function<String, List<Company>> loader,
                           List<String> blockedNames) {
        this(regions, regions.stream().flatMap(r -> loader.apply(r.id()).stream()).toList(), blockedNames);
    }

    /** 지역 없이 회사만 (테스트용): 지역 검증은 건너뛴다 */
    CompanyCatalog(List<Company> companies) {
        this(List.of(), companies, List.of());
    }

    CompanyCatalog(List<Region> regions, List<Company> companies, List<String> blockedNames) {
        validate(companies);
        validateRegions(regions, companies);
        int blocked = blockedNames(companies, blockedNames).size();
        log.info("[CATALOG] regions={} companies={} blocked={} domains={}", regions.size(), companies.size(), blocked,
                companies.stream().map(Company::domain).distinct().sorted(Comparator.naturalOrder()).toList());
        if (blocked > 0) {
            throw new IllegalStateException("실존 기업명과 겹치는 회사 이름: " + blockedNames(companies, blockedNames));
        }
        this.regions = List.copyOf(regions);
        this.regionById = regions.stream()
                .collect(Collectors.toMap(Region::id, r -> r, (a, b) -> a, LinkedHashMap::new));
        this.companies = List.copyOf(companies);
        this.byId = companies.stream()
                .collect(Collectors.toMap(Company::id, c -> c, (a, b) -> a, LinkedHashMap::new));
    }

    static List<Region> loadRegions() {
        return readJson(REGIONS_PATH, new TypeReference<List<Region>>() {
        });
    }

    static List<Company> loadRegionCompanies(String regionId) {
        return load(REGION_DIR + regionId + ".json");
    }

    static List<Company> load(String path) {
        return readJson(path, new TypeReference<List<Company>>() {
        });
    }

    private static <T> T readJson(String path, TypeReference<T> type) {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            return MAPPER.readValue(in, type);
        } catch (IOException | JacksonException e) {
            throw new IllegalStateException("회사 카탈로그를 읽지 못했습니다: " + path + " (" + e.getMessage() + ")", e);
        }
    }

    /** 이름에 실존 기업명(대소문자 무시)이 들어 있는 회사 이름들 */
    static List<String> blockedNames(List<Company> companies, Collection<String> blocked) {
        return companies.stream()
                .map(Company::name)
                .filter(name -> blocked.stream().anyMatch(b -> name.toLowerCase(Locale.ROOT)
                        .contains(b.strip().toLowerCase(Locale.ROOT))))
                .toList();
    }

    /** 지역 id 중복, 회사의 지역 존재 여부, 지역별 회사 수(regions.json companyCount), 회사 이름 중복 */
    static void validateRegions(List<Region> regions, List<Company> companies) {
        if (regions.isEmpty()) {
            return;
        }
        Set<String> regionIds = new HashSet<>();
        for (Region r : regions) {
            if (r == null || r.id() == null || !ID_PATTERN.matcher(r.id()).matches()) {
                throw new IllegalStateException("region id는 kebab-case 영문이어야 합니다: " + (r == null ? null : r.id()));
            }
            if (!regionIds.add(r.id())) {
                throw new IllegalStateException("region id=" + r.id() + ": id가 중복되었습니다");
            }
            requireText(r.name(), "region id=" + r.id(), "name");
            if (r.pin() == null) {
                throw new IllegalStateException("region id=" + r.id() + ": pin이 없습니다");
            }
        }
        Map<String, Long> perRegion = new LinkedHashMap<>();
        Set<String> names = new HashSet<>();
        for (Company c : companies) {
            if (c.regionId() == null || !regionIds.contains(c.regionId())) {
                throw new IllegalStateException("company id=" + c.id() + ": 없는 지역입니다 (" + c.regionId() + ")");
            }
            if (!names.add(c.name())) {
                throw new IllegalStateException("company id=" + c.id() + ": 이름이 중복되었습니다 (" + c.name() + ")");
            }
            perRegion.merge(c.regionId(), 1L, Long::sum);
        }
        for (Region r : regions) {
            long n = perRegion.getOrDefault(r.id(), 0L);
            if (n != r.companyCount()) {
                throw new IllegalStateException("region id=" + r.id() + ": 회사 수가 " + r.companyCount()
                        + "이어야 하는데 " + n + "입니다");
            }
        }
    }

    /** id 형식·중복, 필수 필드, enum, 목록 개수를 검사한다. 문제가 있으면 IllegalStateException */
    static void validate(List<Company> companies) {
        if (companies == null || companies.isEmpty()) {
            throw new IllegalStateException("회사 카탈로그가 비어 있습니다");
        }
        Set<String> ids = new HashSet<>();
        for (Company c : companies) {
            if (c == null) {
                throw new IllegalStateException("회사 카탈로그에 빈 항목이 있습니다");
            }
            String where = "company id=" + c.id();
            if (c.id() == null || c.id().length() > MAX_ID_LENGTH || !ID_PATTERN.matcher(c.id()).matches()) {
                throw new IllegalStateException(where + ": id는 kebab-case 영문 " + MAX_ID_LENGTH + "자 이내여야 합니다");
            }
            if (!ids.add(c.id())) {
                throw new IllegalStateException(where + ": id가 중복되었습니다");
            }
            requireText(c.name(), where, "name");
            if (c.name().length() > MAX_NAME_LENGTH) {
                throw new IllegalStateException(where + ": name은 " + MAX_NAME_LENGTH + "자 이내여야 합니다");
            }
            requireText(c.role(), where, "role");
            requireText(c.description(), where, "description");
            if (c.domain() == null) {
                throw new IllegalStateException(where + ": domain이 없습니다");
            }
            if (c.tier() == null) {
                throw new IllegalStateException(where + ": tier가 없습니다");
            }
            requireList(c.requiredSkills(), MIN_SKILLS, MAX_SKILLS, where, "requiredSkills");
            requireList(c.requirements(), MIN_REQUIREMENTS, MAX_REQUIREMENTS, where, "requirements");
            requireList(c.preferred(), MIN_PREFERRED, MAX_PREFERRED, where, "preferred");
        }
    }

    private static void requireText(String value, String where, String field) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(where + ": " + field + "가 비어 있습니다");
        }
    }

    private static void requireList(List<String> values, int min, int max, String where, String field) {
        if (values == null || values.size() < min || values.size() > max) {
            throw new IllegalStateException(where + ": " + field + "는 " + min + "~" + max + "개여야 합니다");
        }
        for (String v : values) {
            requireText(v, where, field);
        }
    }

    // ===== 조회 =====

    /** 카탈로그 순서 그대로. domain·tier는 null이면 필터 없음 */
    public List<Company> find(CompanyDomain domain, CompanyTier tier) {
        return find(null, domain, tier);
    }

    /** 카탈로그 순서(지역 순 → 분야 → 규모). regionId·domain·tier는 null이면 필터 없음 */
    public List<Company> find(String regionId, CompanyDomain domain, CompanyTier tier) {
        return companies.stream()
                .filter(c -> regionId == null || regionId.equals(c.regionId()))
                .filter(c -> domain == null || c.domain() == domain)
                .filter(c -> tier == null || c.tier() == tier)
                .toList();
    }

    public Optional<Company> findById(String id) {
        return id == null ? Optional.empty() : Optional.ofNullable(byId.get(id));
    }

    /** 없으면 CompanyNotFoundException (404) */
    public Company get(String id) {
        return findById(id).orElseThrow(() -> new CompanyNotFoundException("회사를 찾을 수 없습니다: " + id));
    }

    /** 분야에 속한 회사 id들 (이력 domain 필터용) */
    public List<String> idsOf(CompanyDomain domain) {
        return find(domain, null).stream().map(Company::id).toList();
    }

    public CompanyDomain domainOf(String companyId) {
        return findById(companyId).map(Company::domain).orElse(null);
    }

    public int size() {
        return companies.size();
    }

    public List<Region> regions() {
        return regions;
    }

    public Optional<Region> findRegion(String id) {
        return id == null ? Optional.empty() : Optional.ofNullable(regionById.get(id));
    }

    public String regionOf(String companyId) {
        return findById(companyId).map(Company::regionId).orElse(null);
    }

    /** 이력 필터용: 지역·분야 조건에 맞는 회사 id들 (둘 다 null이면 전체) */
    public List<String> idsOf(String regionId, CompanyDomain domain) {
        return find(regionId, domain, null).stream().map(Company::id).toList();
    }

    // ===== 스택 일치 =====

    /**
     * 지원자 스택 중 필수 스택과 겹치는 것. 대소문자 무시, 같은 이름이거나 한쪽이 "다른 쪽 + 공백"으로 시작하면 일치
     * (Spring ↔ Spring Boot는 일치, C ↔ C++는 불일치). 프론트 일치도 계산과 같은 규칙이다.
     */
    public static List<String> matchedSkills(Collection<String> required, Collection<String> applicant) {
        if (required == null || applicant == null) {
            return List.of();
        }
        return required.stream()
                .filter(r -> applicant.stream().anyMatch(a -> skillMatches(r, a)))
                .toList();
    }

    static boolean skillMatches(String a, String b) {
        if (a == null || b == null) {
            return false;
        }
        String x = a.strip().toLowerCase(Locale.ROOT);
        String y = b.strip().toLowerCase(Locale.ROOT);
        if (x.isEmpty() || y.isEmpty()) {
            return false;
        }
        return x.equals(y) || x.startsWith(y + " ") || y.startsWith(x + " ");
    }
}
