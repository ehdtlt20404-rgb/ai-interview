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

    public PageResponse<InterviewSummary> list(int page, int size, CompanyTier tier, Boolean pass) {
        return list(page, size, tier, pass, null);
    }

    public PageResponse<InterviewSummary> list(int page, int size, CompanyTier tier, Boolean pass,
                                               CompanyDomain domain) {
        return list(page, size, tier, pass, domain, null);
    }

    /**
     * domain·region: 카탈로그 회사로 본 면접 중 그 분야·지역만 (빠른 모드 면접은 제외).
     * 없는 지역이면 InvalidQueryException
     */
    public PageResponse<InterviewSummary> list(int page, int size, CompanyTier tier, Boolean pass,
                                               CompanyDomain domain, String region) {
        if (page < 0) {
            throw new InvalidQueryException("page는 0 이상이어야 합니다");
        }
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw new InvalidQueryException("size는 1~" + MAX_PAGE_SIZE + " 사이여야 합니다");
        }
        if (region != null && companyCatalog.findRegion(region).isEmpty()) {
            throw new InvalidQueryException("없는 지역입니다: " + region);
        }
        boolean filterCompany = domain != null || region != null;
        List<String> companyIds = filterCompany ? companyCatalog.idsOf(region, domain) : NO_COMPANY_FILTER;
        if (companyIds.isEmpty()) {
            companyIds = NO_COMPANY_FILTER; // IN () 방지: 맞는 회사가 없으면 빈 id로 아무것도 안 걸리게
        }
        return PageResponse.of(interviewRepository
                .findSummaries(tier, pass, filterCompany, companyIds, PageRequest.of(page, size))
                .map(s -> s.withCompany(companyCatalog.domainOf(s.companyId()),
                        companyCatalog.regionOf(s.companyId()))));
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
        LocalDate from = fromDate(days, MAX_INTERVIEW_STATS_DAYS);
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
        return new InterviewStats(days, from, tiers);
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
