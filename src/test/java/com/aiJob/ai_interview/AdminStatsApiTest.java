package com.aiJob.ai_interview;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.context.support.WithAnonymousUser;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.domain.Interview;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.JobFamily;
import com.aiJob.ai_interview.dto.Level;
import com.aiJob.ai_interview.repository.InterviewRepository;

/** 관리자 대시보드 집계 API (6-C). 데이터는 도메인 메서드로 만들고 created_at만 JDBC로 맞춘다. LLM 호출 없음 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@WithMockUser(username = "admin", roles = "ADMIN")
class AdminStatsApiTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private InterviewRepository interviewRepository;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private TransactionTemplate tx;

    @BeforeEach
    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM llm_call_log");
        jdbc.update("DELETE FROM interview_question");
        jdbc.update("DELETE FROM interview");
    }

    private static InterviewContext ctx(CompanyTier tier) {
        return new InterviewContext("백엔드 개발자", JobFamily.IT, tier, Career.Y1_3, InterviewType.TECH,
                Level.NORMAL, 3, List.of("Java", "Spring"), "테스트회사", false, "이력");
    }

    private String save(InterviewContext context, LocalDateTime createdAt, Consumer<Interview> setup) {
        String id = tx.execute(status -> {
            Interview i = Interview.create(context);
            for (int n = 1; n <= 2; n++) {
                i.addQuestion("q" + n, "기술", "질문" + n, "의도" + n);
            }
            setup.accept(i);
            return interviewRepository.save(i).getId();
        });
        jdbc.update("UPDATE interview SET created_at = ? WHERE id = ?", Timestamp.valueOf(createdAt), id);
        return id;
    }

    private String finished(CompanyTier tier, LocalDateTime at, int total, AnswerLevel... levels) {
        return finishedAt(ctx(tier), at, total, levels);
    }

    private String finishedAt(InterviewContext context, LocalDateTime at, int total, AnswerLevel... levels) {
        return save(context, at, i -> {
            for (int n = 1; n <= 2; n++) {
                i.answer("q" + n, "답변");
                if (n <= levels.length) {
                    i.assessAnswer("q" + n, levels[n - 1], "gap");
                }
            }
            i.startEvaluating(LocalDateTime.now(), Duration.ofMinutes(3));
            i.finish(total, total >= 70, "요약", List.of(), List.of(), List.of());
        });
    }

    private String inProgress(CompanyTier tier, LocalDateTime at) {
        return save(ctx(tier), at, i -> { });
    }

    private static LocalDateTime daysAgo(int d) {
        return LocalDate.now().minusDays(d).atTime(10, 0);
    }

    @Test
    void overviewAggregatesByDay() throws Exception {
        finished(CompanyTier.SME, daysAgo(0), 80);
        finished(CompanyTier.SME, daysAgo(0), 60);
        inProgress(CompanyTier.SME, daysAgo(0));
        finished(CompanyTier.LARGE, daysAgo(2), 90);
        inProgress(CompanyTier.MID, daysAgo(2));
        finished(CompanyTier.SME, daysAgo(40), 100); // 7일 밖, 전체에는 포함

        mockMvc.perform(get("/api/admin/stats/overview?days=7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days").value(7))
                .andExpect(jsonPath("$.from").value(LocalDate.now().minusDays(6).toString()))
                .andExpect(jsonPath("$.total").value(5))
                .andExpect(jsonPath("$.finished").value(3))
                .andExpect(jsonPath("$.avgTotal").value(76.7))
                .andExpect(jsonPath("$.passRate").value(0.667))
                .andExpect(jsonPath("$.passScore").value(70))
                // 빈 날 포함 7칸, 오늘이 마지막
                .andExpect(jsonPath("$.daily", hasSize(7)))
                .andExpect(jsonPath("$.daily[6].date").value(LocalDate.now().toString()))
                .andExpect(jsonPath("$.daily[6].finished").value(2))
                .andExpect(jsonPath("$.daily[6].inProgress").value(1))
                .andExpect(jsonPath("$.daily[4].finished").value(1))
                .andExpect(jsonPath("$.daily[4].inProgress").value(1))
                .andExpect(jsonPath("$.daily[5].finished").value(0))
                .andExpect(jsonPath("$.daily[0].inProgress").value(0));

        // 전체(days=0): 가장 오래된 면접부터
        mockMvc.perform(get("/api/admin/stats/overview?days=0"))
                .andExpect(jsonPath("$.days").value(0))
                .andExpect(jsonPath("$.from").value(LocalDate.now().minusDays(40).toString()))
                .andExpect(jsonPath("$.total").value(6))
                .andExpect(jsonPath("$.daily", hasSize(41)));

        mockMvc.perform(get("/api/admin/stats/overview?days=366")).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/admin/stats/overview?days=-1")).andExpect(status().isBadRequest());
    }

    @Test
    void histogramBucketsCoverRange() throws Exception {
        for (int score : List.of(0, 9, 10, 55, 69, 70, 99, 100)) {
            finished(CompanyTier.SME, daysAgo(1), score);
        }
        inProgress(CompanyTier.SME, daysAgo(1)); // 점수 없음 → 히스토그램 밖

        mockMvc.perform(get("/api/admin/stats/overview?days=30"))
                .andExpect(jsonPath("$.histogram", hasSize(10)))
                .andExpect(jsonPath("$.histogram[0].from").value(0))
                .andExpect(jsonPath("$.histogram[0].to").value(9))
                .andExpect(jsonPath("$.histogram[0].count").value(2))
                .andExpect(jsonPath("$.histogram[1].count").value(1))
                .andExpect(jsonPath("$.histogram[5].count").value(1))
                .andExpect(jsonPath("$.histogram[6].count").value(1))
                .andExpect(jsonPath("$.histogram[7].count").value(1))
                .andExpect(jsonPath("$.histogram[8].count").value(0))
                // 마지막 칸은 90~100 (100점 포함)
                .andExpect(jsonPath("$.histogram[9].from").value(90))
                .andExpect(jsonPath("$.histogram[9].to").value(100))
                .andExpect(jsonPath("$.histogram[9].count").value(2))
                .andExpect(jsonPath("$.finished").value(8));
    }

    @Test
    void breakdownGroupsByTierRegionDomain() throws Exception {
        // 판교 웹 백엔드 회사 2건(80 합격, 50 불합격), 구로 임베디드 1건(진행 중), 빠른 모드 1건(회사 없음)
        InterviewContext pangyo = ctx(CompanyTier.MID).withCompany("web-backend-mid", CompanyTier.MID, "회사");
        InterviewContext guro = ctx(CompanyTier.SME).withCompany("embedded-sme", CompanyTier.SME, "회사");
        finishedAt(pangyo, daysAgo(1), 80);
        finishedAt(pangyo, daysAgo(1), 50);
        save(guro, daysAgo(1), i -> { });
        finished(CompanyTier.LARGE, daysAgo(1), 75);

        mockMvc.perform(get("/api/admin/stats/breakdown?days=30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tiers", hasSize(CompanyTier.values().length)))
                .andExpect(jsonPath("$.tiers[?(@.key=='MID')].label").value("중견기업"))
                .andExpect(jsonPath("$.tiers[?(@.key=='MID')].interviews").value(2))
                .andExpect(jsonPath("$.tiers[?(@.key=='MID')].avgTotal").value(65.0))
                .andExpect(jsonPath("$.tiers[?(@.key=='MID')].passRate").value(0.5))
                .andExpect(jsonPath("$.tiers[?(@.key=='LARGE')].interviews").value(1))
                .andExpect(jsonPath("$.regions[?(@.key=='pangyo')].interviews").value(2))
                .andExpect(jsonPath("$.regions[?(@.key=='pangyo')].avgTotal").value(65.0))
                .andExpect(jsonPath("$.regions[?(@.key=='guro')].interviews").value(1))
                .andExpect(jsonPath("$.regions[?(@.key=='guro')].finished").value(0))
                .andExpect(jsonPath("$.domains[?(@.key=='WEB_BACKEND')].interviews").value(2))
                .andExpect(jsonPath("$.domains[?(@.key=='EMBEDDED')].interviews").value(1))
                .andExpect(jsonPath("$.domains[?(@.key=='GAME')].interviews").value(0));
        // 전체 기간도 된다
        mockMvc.perform(get("/api/admin/stats/breakdown?days=0")).andExpect(status().isOk())
                .andExpect(jsonPath("$.tiers[?(@.key=='MID')].interviews").value(2));
    }

    @Test
    void levelsDistributionFiltersByTier() throws Exception {
        finished(CompanyTier.SME, daysAgo(1), 80, AnswerLevel.L3, AnswerLevel.L1);
        finished(CompanyTier.SME, daysAgo(1), 60, AnswerLevel.L1);
        finished(CompanyTier.LARGE, daysAgo(1), 70, AnswerLevel.L4, AnswerLevel.L4);
        save(ctx(CompanyTier.LARGE), daysAgo(1), i -> {
            i.answer("q1", "답변");
            i.insertFollowUpAfter("q1", "q1-f", "기술", "꼬리", "의도");
            i.insertFollowUpAfter("q2", "q2-f", "기술", "꼬리2", "의도");
        });

        mockMvc.perform(get("/api/admin/stats/levels?days=30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tier").doesNotExist())
                .andExpect(jsonPath("$.classified").value(5))
                .andExpect(jsonPath("$.levels", hasSize(5)))
                .andExpect(jsonPath("$.levels[1].level").value("L1"))
                .andExpect(jsonPath("$.levels[1].count").value(2))
                .andExpect(jsonPath("$.levels[1].ratio").value(0.4))
                .andExpect(jsonPath("$.levels[4].ratio").value(0.4))
                .andExpect(jsonPath("$.followUps", hasSize(CompanyTier.values().length)))
                .andExpect(jsonPath("$.followUps[?(@.tier=='LARGE')].interviews").value(2))
                .andExpect(jsonPath("$.followUps[?(@.tier=='LARGE')].followUps").value(2))
                .andExpect(jsonPath("$.followUps[?(@.tier=='LARGE')].avgFollowUps").value(1.0))
                .andExpect(jsonPath("$.followUps[?(@.tier=='SME')].avgFollowUps").value(0.0));

        mockMvc.perform(get("/api/admin/stats/levels?days=30&tier=SME"))
                .andExpect(jsonPath("$.tier").value("SME"))
                .andExpect(jsonPath("$.classified").value(3))
                .andExpect(jsonPath("$.levels[1].count").value(2))
                .andExpect(jsonPath("$.levels[1].ratio").value(0.667))
                .andExpect(jsonPath("$.levels[3].count").value(1))
                .andExpect(jsonPath("$.levels[4].count").value(0));
        mockMvc.perform(get("/api/admin/stats/levels?days=30&tier=COBOL")).andExpect(status().isBadRequest());
    }

    @Test
    void llmDailyGroupsByDayAndOp() throws Exception {
        String sql = "INSERT INTO llm_call_log (interview_id, op, model, in_tok, out_tok, max_tok, ms, retry, ok,"
                + " truncated, created_at) VALUES (NULL, ?, 'm', ?, ?, 1000, ?, 0, ?, ?, ?)";
        jdbc.update(sql, "QUESTIONS", 100, 50, 1000, true, false, Timestamp.valueOf(daysAgo(0)));
        jdbc.update(sql, "QUESTIONS", 200, 70, 3000, false, false, Timestamp.valueOf(daysAgo(0)));
        jdbc.update(sql, "FINISH", 300, 90, 2000, true, true, Timestamp.valueOf(daysAgo(1)));

        mockMvc.perform(get("/api/admin/stats/llm/daily?days=7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.daily", hasSize(7)))
                .andExpect(jsonPath("$.daily[6].calls").value(2))
                .andExpect(jsonPath("$.daily[6].inTok").value(300))
                .andExpect(jsonPath("$.daily[6].outTok").value(120))
                .andExpect(jsonPath("$.daily[5].calls").value(1))
                .andExpect(jsonPath("$.ops", hasSize(2)))
                .andExpect(jsonPath("$.ops[0].op").value("FINISH"))
                .andExpect(jsonPath("$.ops[0].truncatedRate").value(1.0))
                .andExpect(jsonPath("$.ops[1].op").value("QUESTIONS"))
                .andExpect(jsonPath("$.ops[1].avgMs").value(2000.0))
                .andExpect(jsonPath("$.ops[1].failures").value(1))
                .andExpect(jsonPath("$.ops[1].failureRate").value(0.5));
    }

    @Test
    void emptyPeriodReturnsZeros() throws Exception {
        mockMvc.perform(get("/api/admin/stats/overview?days=0"))
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.avgTotal").doesNotExist())
                .andExpect(jsonPath("$.daily", hasSize(1)))
                .andExpect(jsonPath("$.histogram", hasSize(10)));
        mockMvc.perform(get("/api/admin/stats/levels?days=0")).andExpect(jsonPath("$.classified").value(0));
        mockMvc.perform(get("/api/admin/stats/llm/daily?days=0")).andExpect(jsonPath("$.ops", hasSize(0)));
    }

    @Test
    @WithAnonymousUser
    void statsRequireAdmin() throws Exception {
        for (String path : List.of("/api/admin/stats/overview", "/api/admin/stats/breakdown?days=7",
                "/api/admin/stats/levels?tier=SME", "/api/admin/stats/llm/daily")) {
            mockMvc.perform(get(path)).andExpect(status().isUnauthorized());
        }
    }

    @Test
    @WithMockUser(username = "user", roles = "USER")
    void statsForbiddenForNonAdmin() throws Exception {
        mockMvc.perform(get("/api/admin/stats/overview")).andExpect(status().isForbidden());
    }
}
