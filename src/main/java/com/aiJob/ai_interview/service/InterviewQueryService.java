package com.aiJob.ai_interview.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.aiJob.ai_interview.catalog.CompanyCatalog;
import com.aiJob.ai_interview.catalog.Region;
import com.aiJob.ai_interview.config.InterviewProperties;
import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.domain.Interview;
import com.aiJob.ai_interview.domain.InterviewQuestion;
import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.query.InterviewDetail;
import com.aiJob.ai_interview.dto.query.InterviewStats;
import com.aiJob.ai_interview.dto.query.InterviewSummary;
import com.aiJob.ai_interview.dto.query.LlmStats;
import com.aiJob.ai_interview.dto.query.PageResponse;
import com.aiJob.ai_interview.exception.InterviewNotFoundException;
import com.aiJob.ai_interview.exception.InvalidQueryException;
import com.aiJob.ai_interview.repository.InterviewRepository;
import com.aiJob.ai_interview.repository.LlmCallLogRepository;

/** 조회·통계 (읽기 전용, LLM 호출 없음) */
@Service
@Transactional(readOnly = true)
public class InterviewQueryService {

    static final int MAX_PAGE_SIZE = 50;
    static final int MAX_LLM_STATS_DAYS = 90;
    static final int MAX_INTERVIEW_STATS_DAYS = 365;
    /** domain 필터가 없을 때 IN 절에 넣는 자리표시 (filterCompany=false라 쓰이지 않음) */
    static final List<String> NO_COMPANY_FILTER = List.of("");

    private final InterviewRepository interviewRepository;
    private final LlmCallLogRepository llmCallLogRepository;
    private final InterviewProperties interviewProperties;
    private final CompanyCatalog companyCatalog;

    public InterviewQueryService(InterviewRepository interviewRepository, LlmCallLogRepository llmCallLogRepository,
                                 InterviewProperties interviewProperties, CompanyCatalog companyCatalog) {
        this.interviewRepository = interviewRepository;
        this.llmCallLogRepository = llmCallLogRepository;
        this.interviewProperties = interviewProperties;
        this.companyCatalog = companyCatalog;
    }

    // ===== 목록 =====

    /** 생성일 필터가 없을 때 쓰는 끝값 (null 파라미터 비교를 피하려고) */
    static final LocalDateTime MIN_TIME = LocalDateTime.of(1970, 1, 1, 0, 0);
    static final LocalDateTime MAX_TIME = LocalDateTime.of(9999, 1, 1, 0, 0);

    public PageResponse<InterviewSummary> list(int page, int size, CompanyTier tier, Boolean pass) {
        return list(page, size, new InterviewListFilter(tier, pass, null, null, null, null, null));
    }

    /**
     * domain·region·companyId: 카탈로그 회사로 본 면접 중 그것만 (빠른 모드 면접은 제외).
     * 없는 지역·회사이거나 from이 to보다 늦으면 InvalidQueryException
     */
    public PageResponse<InterviewSummary> list(int page, int size, InterviewListFilter filter) {
        CompanyDomain domain = filter.domain();
        String region = filter.region();
        String companyId = filter.companyId() == null || filter.companyId().isBlank() ? null : filter.companyId();
        if (page < 0) {
            throw new InvalidQueryException("page는 0 이상이어야 합니다");
        }
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw new InvalidQueryException("size는 1~" + MAX_PAGE_SIZE + " 사이여야 합니다");
        }
        if (region != null && companyCatalog.findRegion(region).isEmpty()) {
            throw new InvalidQueryException("없는 지역입니다: " + region);
        }
        if (companyId != null && companyCatalog.findById(companyId).isEmpty()) {
            throw new InvalidQueryException("없는 회사입니다: " + companyId);
        }
        if (filter.from() != null && filter.to() != null && filter.from().isAfter(filter.to())) {
            throw new InvalidQueryException("from은 to보다 늦을 수 없습니다");
        }
        boolean filterCompany = domain != null || region != null || companyId != null;
        List<String> companyIds = filterCompany ? companyIds(region, domain, companyId) : NO_COMPANY_FILTER;
        if (companyIds.isEmpty()) {
            companyIds = NO_COMPANY_FILTER; // IN () 방지: 맞는 회사가 없으면 빈 id로 아무것도 안 걸리게
        }
        LocalDateTime fromTime = filter.from() == null ? MIN_TIME : filter.from().atStartOfDay();
        LocalDateTime toTime = filter.to() == null ? MAX_TIME : filter.to().plusDays(1).atStartOfDay();
        return PageResponse.of(interviewRepository
                .findSummaries(filter.tier(), filter.pass(), filterCompany, companyIds, fromTime, toTime,
                        PageRequest.of(page, size))
                .map(s -> s.withCompany(companyCatalog.domainOf(s.companyId()),
                        companyCatalog.regionOf(s.companyId()))));
    }

    /** 지역·분야로 고른 회사 중 companyId (주면 그 회사만) */
    private List<String> companyIds(String region, CompanyDomain domain, String companyId) {
        List<String> ids = region != null || domain != null ? companyCatalog.idsOf(region, domain) : null;
        if (companyId == null) {
            return ids;
        }
        return ids == null || ids.contains(companyId) ? List.of(companyId) : List.of();
    }

    // ===== 상세 =====

    /** 질문까지 fetch join 1번으로 읽는다 (N+1 없음) */
    public InterviewDetail detail(String id) {
        Interview i = interviewRepository.findWithQuestionsById(id)
                .orElseThrow(() -> new InterviewNotFoundException("면접을 찾을 수 없습니다"));
        InterviewDetail.Context context = new InterviewDetail.Context(i.getRole(), i.getJobFamily(),
                i.getCompanyTier(), i.getSkills(), i.getCompanyName(), i.getCareer(), i.getInterviewType(),
                i.getLevel(), i.getQuestionCount(), i.isIncludeAiQuestion(), i.getCompanyId(),
                companyCatalog.domainOf(i.getCompanyId()), companyCatalog.regionOf(i.getCompanyId()));
        List<InterviewDetail.QuestionDetail> questions = i.getQuestions().stream()
                .map(InterviewQueryService::toQuestionDetail)
                .toList();
        InterviewDetail.Result result = i.getStatus() == InterviewStatus.FINISHED
                ? new InterviewDetail.Result(i.getTotal(), Boolean.TRUE.equals(i.getPass()), i.getSummary(),
                        i.getStrengths(), i.getWeaknesses())
                : null;
        return new InterviewDetail(i.getId(), i.getStatus(), i.getCreatedAt(), i.getFinishedAt(),
                interviewProperties.passScore(), context,
                questions, result);
    }

    private static InterviewDetail.QuestionDetail toQuestionDetail(InterviewQuestion q) {
        return new InterviewDetail.QuestionDetail(q.getQid(), q.getSeq(), q.getCategory(), q.getQuestion(),
                q.getIntent(), q.isFollow(), q.getParentQid(), q.getAnswer(), q.getAnsweredAt(),
                q.getAnswerLevel(), q.getAnswerGap(), q.getScore(), q.getFeedback(), q.getBetter());
    }

    // ===== 통계 =====

    public LlmStats llmStats(int days) {
        LocalDate from = fromDate(days, MAX_LLM_STATS_DAYS);
        List<LlmStats.Row> rows = llmCallLogRepository.dailyStats(from.atStartOfDay()).stream()
                .map(r -> new LlmStats.Row((LocalDate) r[0], (String) r[1], num(r[2]), num(r[3]), num(r[4]),
                        round(r[5] == null ? 0 : ((Number) r[5]).doubleValue(), 1), num(r[6]), num(r[7])))
                .toList();
        return new LlmStats(days, from, rows);
    }

    public InterviewStats interviewStats(int days) {
        return interviewStatsFrom(fromDate(days, MAX_INTERVIEW_STATS_DAYS), days);
    }

    /** from(포함)부터의 tier·지역·분야 통계 (관리자 대시보드 breakdown은 "전체" 기간도 쓴다) */
    public InterviewStats interviewStatsFrom(LocalDate from, int days) {
        LocalDateTime fromTime = from.atStartOfDay();

        Map<CompanyTier, Object[]> base = new EnumMap<>(CompanyTier.class);
        interviewRepository.statsByTier(fromTime, InterviewStatus.FINISHED)
                .forEach(r -> base.put((CompanyTier) r[0], r));
        Map<CompanyTier, Long> follows = new EnumMap<>(CompanyTier.class);
        interviewRepository.followUpCountsByTier(fromTime).forEach(r -> follows.put((CompanyTier) r[0], num(r[1])));
        Map<CompanyTier, Map<AnswerLevel, Long>> levels = new EnumMap<>(CompanyTier.class);
        interviewRepository.answerLevelCountsByTier(fromTime).forEach(r -> levels
                .computeIfAbsent((CompanyTier) r[0], t -> new EnumMap<>(AnswerLevel.class))
                .put((AnswerLevel) r[1], num(r[2])));

        List<InterviewStats.TierStat> tiers = java.util.Arrays.stream(CompanyTier.values()).map(tier -> {
            Object[] r = base.get(tier);
            long interviews = r == null ? 0 : num(r[1]);
            long finished = r == null ? 0 : num(r[2]);
            Double avgTotal = r == null || r[3] == null ? null : round(((Number) r[3]).doubleValue(), 1);
            Double passRate = finished == 0 ? null : round((double) num(r[4]) / finished, 3);
            double avgFollowUps = interviews == 0 ? 0 : round((double) follows.getOrDefault(tier, 0L) / interviews, 2);
            Map<AnswerLevel, Long> levelCounts = levels.getOrDefault(tier, Map.of());
            long classified = levelCounts.values().stream().mapToLong(Long::longValue).sum();
            Map<String, Double> distribution = new LinkedHashMap<>();
            for (AnswerLevel level : AnswerLevel.values()) {
                distribution.put(level.name(),
                        classified == 0 ? 0.0 : round((double) levelCounts.getOrDefault(level, 0L) / classified, 3));
            }
            return new InterviewStats.TierStat(tier, interviews, finished, avgTotal, passRate, avgFollowUps,
                    classified, distribution);
        }).toList();
        return new InterviewStats(days, from, tiers, groupStats(fromTime, true), groupStats(fromTime, false));
    }

    /** 회사별 집계를 카탈로그로 지역(byRegion) 또는 분야별로 묶는다. 묶음은 전체(0 포함)를 정해진 순서로 */
    private List<InterviewStats.GroupStat> groupStats(LocalDateTime fromTime, boolean byRegion) {
        Map<String, long[]> sums = new LinkedHashMap<>();
        if (byRegion) {
            companyCatalog.regions().forEach(r -> sums.put(r.id(), new long[5]));
        } else {
            java.util.Arrays.stream(CompanyDomain.values()).forEach(d -> sums.put(d.name(), new long[5]));
        }
        for (Object[] r : interviewRepository.statsByCompany(fromTime, InterviewStatus.FINISHED)) {
            String companyId = (String) r[0];
            CompanyDomain domain = companyCatalog.domainOf(companyId);
            String key = byRegion ? companyCatalog.regionOf(companyId) : domain == null ? null : domain.name();
            long[] acc = key == null ? null : sums.get(key);
            if (acc == null) {
                continue; // 카탈로그에 없는 회사
            }
            for (int k = 0; k < 5; k++) {
                acc[k] += num(r[k + 1]);
            }
        }
        return sums.entrySet().stream().map(e -> {
            long[] a = e.getValue(); // 면접, 완료, 점수 합, 점수 있는 완료, 합격
            String label = byRegion
                    ? companyCatalog.findRegion(e.getKey()).map(Region::name).orElse(e.getKey())
                    : CompanyDomain.valueOf(e.getKey()).label();
            Double avgTotal = a[3] == 0 ? null : round((double) a[2] / a[3], 1);
            Double passRate = a[1] == 0 ? null : round((double) a[4] / a[1], 3);
            return new InterviewStats.GroupStat(e.getKey(), label, a[0], a[1], avgTotal, passRate);
        }).toList();
    }

    /** 오늘 포함 days일의 시작일. 범위 밖이면 400 */
    private static LocalDate fromDate(int days, int max) {
        if (days < 1 || days > max) {
            throw new InvalidQueryException("days는 1~" + max + " 사이여야 합니다");
        }
        return LocalDate.now().minusDays(days - 1L);
    }

    private static long num(Object o) {
        return o == null ? 0 : ((Number) o).longValue();
    }

    static double round(double value, int digits) {
        double scale = Math.pow(10, digits);
        return Math.round(value * scale) / scale;
    }
}
