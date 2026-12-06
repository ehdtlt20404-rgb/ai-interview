package com.aiJob.ai_interview.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.aiJob.ai_interview.config.InterviewProperties;
import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.query.InterviewStats;
import com.aiJob.ai_interview.dto.query.InterviewStats.GroupStat;
import com.aiJob.ai_interview.dto.query.stats.LlmDaily;
import com.aiJob.ai_interview.dto.query.stats.StatsBreakdown;
import com.aiJob.ai_interview.dto.query.stats.StatsLevels;
import com.aiJob.ai_interview.dto.query.stats.StatsOverview;
import com.aiJob.ai_interview.exception.InvalidQueryException;
import com.aiJob.ai_interview.repository.InterviewRepository;
import com.aiJob.ai_interview.repository.LlmCallLogRepository;

/**
 * 관리자 대시보드 집계 (6-C). 모두 DB GROUP BY 결과만 받아 모양을 맞춘다 (면접·로그를 통째로 읽지 않는다).
 * days: 1~365 = 오늘 포함 최근 N일, 0 = 전체 (가장 오래된 기록부터)
 */
@Service
@Transactional(readOnly = true)
public class AdminStatsService {

    static final int MAX_DAYS = 365;
    /** 일별 그래프 최대 칸 수 ("전체"라도 최근 365일) */
    static final int MAX_DAILY = 365;
    static final int BUCKETS = 10;

    private final InterviewRepository interviewRepository;
    private final LlmCallLogRepository llmCallLogRepository;
    private final InterviewQueryService queryService;
    private final InterviewProperties interviewProperties;

    public AdminStatsService(InterviewRepository interviewRepository, LlmCallLogRepository llmCallLogRepository,
                             InterviewQueryService queryService, InterviewProperties interviewProperties) {
        this.interviewRepository = interviewRepository;
        this.llmCallLogRepository = llmCallLogRepository;
        this.queryService = queryService;
        this.interviewProperties = interviewProperties;
    }

    public StatsOverview overview(int days) {
        LocalDate from = interviewFrom(days);
        LocalDateTime fromTime = from.atStartOfDay();
        Object[] t = interviewRepository.overviewTotals(fromTime, InterviewStatus.FINISHED).getFirst();
        long total = num(t[0]);
        long finished = num(t[1]);
        Double avgTotal = t[2] == null ? null : InterviewQueryService.round(((Number) t[2]).doubleValue(), 1);
        Double passRate = finished == 0 ? null : InterviewQueryService.round((double) num(t[3]) / finished, 3);

        long[] counts = new long[BUCKETS];
        for (Object[] r : interviewRepository.scoreBuckets(fromTime, InterviewStatus.FINISHED)) {
            int bucket = Math.min(BUCKETS - 1, Math.max(0, ((Number) r[0]).intValue()));
            counts[bucket] += num(r[1]);
        }
        List<StatsOverview.Bucket> histogram = new ArrayList<>();
        for (int b = 0; b < BUCKETS; b++) {
            histogram.add(new StatsOverview.Bucket(b * 10, b == BUCKETS - 1 ? 100 : b * 10 + 9, counts[b]));
        }

        Map<LocalDate, long[]> byDay = new HashMap<>();
        for (Object[] r : interviewRepository.dailyCounts(fromTime, InterviewStatus.FINISHED)) {
            byDay.put((LocalDate) r[0], new long[] {num(r[1]), num(r[2])});
        }
        List<StatsOverview.Day> daily = new ArrayList<>();
        for (LocalDate d : dailyRange(from)) {
            long[] c = byDay.getOrDefault(d, new long[2]);
            daily.add(new StatsOverview.Day(d, c[1], c[0] - c[1]));
        }
        return new StatsOverview(days, from, total, finished, avgTotal, passRate, interviewProperties.passScore(),
                histogram, daily);
    }

    public StatsBreakdown breakdown(int days) {
        LocalDate from = interviewFrom(days);
        InterviewStats s = queryService.interviewStatsFrom(from, days);
        List<GroupStat> tiers = s.tiers().stream()
                .map(t -> new GroupStat(t.tier().name(), t.tier().label(), t.interviews(), t.finished(),
                        t.avgTotal(), t.passRate()))
                .toList();
        return new StatsBreakdown(days, from, tiers, s.regions(), s.domains());
    }

    public StatsLevels levels(int days, CompanyTier tier) {
        LocalDate from = interviewFrom(days);
        LocalDateTime fromTime = from.atStartOfDay();
        Map<AnswerLevel, Long> counts = new EnumMap<>(AnswerLevel.class);
        interviewRepository.answerLevelCounts(fromTime, tier).forEach(r -> counts.put((AnswerLevel) r[0], num(r[1])));
        long classified = counts.values().stream().mapToLong(Long::longValue).sum();
        List<StatsLevels.Level> levels = Arrays.stream(AnswerLevel.values())
                .map(l -> new StatsLevels.Level(l.name(), counts.getOrDefault(l, 0L),
                        classified == 0 ? 0 : InterviewQueryService.round((double) counts.getOrDefault(l, 0L) / classified, 3)))
                .toList();

        Map<CompanyTier, Long> interviews = new EnumMap<>(CompanyTier.class);
        interviewRepository.statsByTier(fromTime, InterviewStatus.FINISHED)
                .forEach(r -> interviews.put((CompanyTier) r[0], num(r[1])));
        Map<CompanyTier, Long> follows = new EnumMap<>(CompanyTier.class);
        interviewRepository.followUpCountsByTier(fromTime).forEach(r -> follows.put((CompanyTier) r[0], num(r[1])));
        List<StatsLevels.FollowUps> followUps = Arrays.stream(CompanyTier.values()).map(t -> {
            long n = interviews.getOrDefault(t, 0L);
            long f = follows.getOrDefault(t, 0L);
            return new StatsLevels.FollowUps(t, n, f, n == 0 ? 0 : InterviewQueryService.round((double) f / n, 2));
        }).toList();
        return new StatsLevels(days, from, tier, classified, levels, followUps);
    }

    public LlmDaily llmDaily(int days) {
        validate(days);
        LocalDate from = days == 0 ? firstDay(llmCallLogRepository.firstCreatedAt()) : recent(days);
        LocalDateTime fromTime = from.atStartOfDay();
        Map<LocalDate, Object[]> byDay = new HashMap<>();
        llmCallLogRepository.dailyTotals(fromTime).forEach(r -> byDay.put((LocalDate) r[0], r));
        List<LlmDaily.Day> daily = new ArrayList<>();
        for (LocalDate d : dailyRange(from)) {
            Object[] r = byDay.get(d);
            daily.add(r == null ? new LlmDaily.Day(d, 0, 0, 0) : new LlmDaily.Day(d, num(r[1]), num(r[2]), num(r[3])));
        }
        List<LlmDaily.Op> ops = llmCallLogRepository.opStats(fromTime).stream().map(r -> {
            long calls = num(r[1]);
            long failures = num(r[3]);
            long truncated = num(r[4]);
            double avgMs = r[2] == null ? 0 : InterviewQueryService.round(((Number) r[2]).doubleValue(), 1);
            return new LlmDaily.Op((String) r[0], calls, avgMs, failures, truncated,
                    calls == 0 ? 0 : InterviewQueryService.round((double) failures / calls, 3),
                    calls == 0 ? 0 : InterviewQueryService.round((double) truncated / calls, 3));
        }).toList();
        return new LlmDaily(days, from, daily, ops);
    }

    // ===== 기간 =====

    private LocalDate interviewFrom(int days) {
        validate(days);
        return days == 0 ? firstDay(interviewRepository.firstCreatedAt()) : recent(days);
    }

    private static void validate(int days) {
        if (days < 0 || days > MAX_DAYS) {
            throw new InvalidQueryException("days는 0(전체) 또는 1~" + MAX_DAYS + " 사이여야 합니다");
        }
    }

    private static LocalDate recent(int days) {
        return LocalDate.now().minusDays(days - 1L);
    }

    /** "전체": 가장 오래된 기록의 날짜 (기록이 없으면 오늘) */
    private static LocalDate firstDay(LocalDateTime first) {
        LocalDate today = LocalDate.now();
        return first == null || first.toLocalDate().isAfter(today) ? today : first.toLocalDate();
    }

    /** from~오늘 하루씩, 최근 MAX_DAILY일까지 */
    private static List<LocalDate> dailyRange(LocalDate from) {
        LocalDate today = LocalDate.now();
        LocalDate start = from.isBefore(today.minusDays(MAX_DAILY - 1L)) ? today.minusDays(MAX_DAILY - 1L) : from;
        List<LocalDate> out = new ArrayList<>();
        for (LocalDate d = start; !d.isAfter(today); d = d.plusDays(1)) {
            out.add(d);
        }
        return out;
    }

    private static long num(Object o) {
        return o == null ? 0 : ((Number) o).longValue();
    }
}
