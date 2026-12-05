package com.aiJob.ai_interview;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.function.Consumer;

import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;

import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.domain.Interview;
import com.aiJob.ai_interview.domain.QuestionEvaluation;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.JobFamily;
import com.aiJob.ai_interview.dto.Level;
import com.aiJob.ai_interview.repository.InterviewRepository;

import jakarta.persistence.EntityManagerFactory;

/**
 * 조회·통계 API (2-3, 6-A에서 목록·통계는 /api/admin/** 로 이동). 데이터는 도메인 메서드로 만들고 created_at만 JDBC로 맞춘다.
 * 관리자 API라 클래스 전체를 ADMIN 사용자로 호출한다 (상세 GET /api/interviews/{id}는 공개 그대로). LLM 호출 없음.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@WithMockUser(username = "admin", roles = "ADMIN")
class InterviewQueryApiTest {

    private static final String RESUME = "이력서본문-노출금지";
    private static final String ANSWER = "답변본문-노출금지 READ COMMITTED를 썼습니다";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private InterviewRepository interviewRepository;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private TransactionTemplate tx;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @BeforeEach
    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM llm_call_log");
        jdbc.update("DELETE FROM interview_question");
        jdbc.update("DELETE FROM interview");
    }

    // ===== fixtures =====

    private static InterviewContext ctx(CompanyTier tier) {
        return new InterviewContext("백엔드 개발자", JobFamily.IT, tier, Career.Y1_3, InterviewType.TECH,
                Level.NORMAL, 3, List.of("Java", "Spring"), "테스트회사", false, RESUME);
    }

    /** 기본 질문 q1~q3를 가진 면접을 저장하고, created_at을 createdAt으로 맞춘다 */
    private String saveInterview(CompanyTier tier, LocalDateTime createdAt, Consumer<Interview> setup) {
        String id = tx.execute(status -> {
            Interview i = Interview.create(ctx(tier));
            for (int n = 1; n <= 3; n++) {
                i.addQuestion("q" + n, "기술", "질문" + n, "의도" + n);
            }
            setup.accept(i);
            return interviewRepository.save(i).getId();
        });
        jdbc.update("UPDATE interview SET created_at = ? WHERE id = ?", Timestamp.valueOf(createdAt), id);
        return id;
    }

    private String saveInProgress(CompanyTier tier, LocalDateTime createdAt) {
        return saveInterview(tier, createdAt, i -> { });
    }

    /** 전 문항 답변 → 평가 완료. levels[n]은 q(n+1)의 답변 수준 */
    private String saveFinished(CompanyTier tier, LocalDateTime createdAt, int total, boolean pass,
                                AnswerLevel... levels) {
        return saveInterview(tier, createdAt, i -> {
            for (int n = 1; n <= 3; n++) {
                i.answer("q" + n, ANSWER);
                if (n <= levels.length) {
                    i.assessAnswer("q" + n, levels[n - 1], "gap" + n);
                }
            }
            i.startEvaluating(LocalDateTime.now(), Duration.ofMinutes(3));
            i.finish(total, pass, "요약", List.of("강점"), List.of("약점"), List.of(
                    new QuestionEvaluation("q1", 7, "피드백1", "개선1"),
                    new QuestionEvaluation("q2", 6, "피드백2", "개선2"),
                    new QuestionEvaluation("q3", 5, "피드백3", "개선3")));
        });
    }

    private void saveLlmLog(LocalDateTime at, String op, int inTok, int outTok, int ms, boolean ok,
                            boolean truncated) {
        jdbc.update("INSERT INTO llm_call_log (interview_id, op, model, in_tok, out_tok, max_tok, ms, retry, ok,"
                        + " truncated, created_at) VALUES (NULL, ?, 'm', ?, ?, 1000, ?, 0, ?, ?, ?)",
                op, inTok, outTok, ms, ok, truncated, Timestamp.valueOf(at));
    }

    private ResultActions getJson(String url) throws Exception {
        return mockMvc.perform(get(url));
    }

    private static LocalDateTime hoursAgo(int h) {
        return LocalDateTime.now().minusHours(h);
    }

    // ===== 목록 =====

    @Test
    void list_newestFirst_paged() throws Exception {
        String oldest = saveInProgress(CompanyTier.SME, hoursAgo(3));
        String middle = saveInProgress(CompanyTier.MID, hoursAgo(2));
        String newest = saveInProgress(CompanyTier.LARGE, hoursAgo(1));

        getJson("/api/admin/interviews?page=0&size=2")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(2))
                .andExpect(jsonPath("$.content[0].id").value(newest))
                .andExpect(jsonPath("$.content[1].id").value(middle))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(2));
        getJson("/api/admin/interviews?page=1&size=2")
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].id").value(oldest));
        getJson("/api/admin/interviews")
                .andExpect(jsonPath("$.size").value(20))
                .andExpect(jsonPath("$.content[0].companyTier").value("LARGE"))
                .andExpect(jsonPath("$.content[0].status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.content[0].total").isEmpty());
    }

    @Test
    void list_filterByTierAndPass() throws Exception {
        String smePass = saveFinished(CompanyTier.SME, hoursAgo(4), 80, true);
        saveFinished(CompanyTier.SME, hoursAgo(3), 40, false);
        saveFinished(CompanyTier.LARGE, hoursAgo(2), 75, true);
        saveInProgress(CompanyTier.SME, hoursAgo(1));

        getJson("/api/admin/interviews?tier=SME&pass=true")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(smePass))
                .andExpect(jsonPath("$.content[0].total").value(80))
                .andExpect(jsonPath("$.content[0].pass").value(true))
                .andExpect(jsonPath("$.content[0].companyName").value("테스트회사"))
                .andExpect(jsonPath("$.content[0].career").value("Y1_3"))
                .andExpect(jsonPath("$.content[0].role").value("백엔드 개발자"));
        getJson("/api/admin/interviews?tier=SME").andExpect(jsonPath("$.totalElements").value(3));
        getJson("/api/admin/interviews?pass=true").andExpect(jsonPath("$.totalElements").value(2));
        getJson("/api/admin/interviews?pass=false").andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void list_sizeOver50_returns400() throws Exception {
        getJson("/api/admin/interviews?size=51")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
        getJson("/api/admin/interviews?size=50").andExpect(status().isOk());
        getJson("/api/admin/interviews?size=0").andExpect(status().isBadRequest());
        getJson("/api/admin/interviews?page=-1").andExpect(status().isBadRequest());
        getJson("/api/admin/interviews?tier=HUGE")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
        getJson("/api/admin/interviews?size=abc").andExpect(status().isBadRequest());
    }

    @Test
    void list_excludesResumeAndAnswers() throws Exception {
        saveFinished(CompanyTier.SME, hoursAgo(1), 80, true, AnswerLevel.L2);

        String body = getJson("/api/admin/interviews").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        assertThat(body).doesNotContain(RESUME).doesNotContain("답변본문")
                .doesNotContain("\"resume\"").doesNotContain("\"answer").doesNotContain("\"questions\"");
    }

    // ===== 상세 =====

    @Test
    void detail_questionsOrderedBySeq_withFollowUps() throws Exception {
        String id = saveInterview(CompanyTier.MID, hoursAgo(1), i -> {
            i.answer("q1", ANSWER);
            i.insertFollowUpAfter("q1", "q1-f", "기술", "꼬리질문", "깊이 확인");
        });

        getJson("/api/interviews/" + id)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questions.length()").value(4))
                .andExpect(jsonPath("$.questions[0].id").value("q1"))
                .andExpect(jsonPath("$.questions[1].id").value("q1-f"))
                .andExpect(jsonPath("$.questions[1].follow").value(true))
                .andExpect(jsonPath("$.questions[1].parentId").value("q1"))
                .andExpect(jsonPath("$.questions[2].id").value("q2"))
                .andExpect(jsonPath("$.questions[2].follow").value(false))
                .andExpect(jsonPath("$.questions[3].id").value("q3"))
                .andExpect(jsonPath("$.questions[*].seq").value(org.hamcrest.Matchers.contains(1, 2, 3, 4)))
                .andExpect(jsonPath("$.questions[0].answer").value(ANSWER))
                .andExpect(jsonPath("$.questions[1].answer").isEmpty())
                // 컨텍스트
                .andExpect(jsonPath("$.context.jobFamily").value("IT"))
                .andExpect(jsonPath("$.context.companyTier").value("MID"))
                .andExpect(jsonPath("$.context.skills[1]").value("Spring"))
                .andExpect(jsonPath("$.context.companyName").value("테스트회사"))
                .andExpect(jsonPath("$.context.career").value("Y1_3"))
                .andExpect(jsonPath("$.context.level").value("NORMAL"))
                .andExpect(jsonPath("$.context.includeAiQuestion").value(false));
    }

    @Test
    void detail_includesAnswerLevelAndGap() throws Exception {
        String inProgress = saveInterview(CompanyTier.LARGE, hoursAgo(2), i -> {
            i.answer("q1", ANSWER);
            i.assessAnswer("q1", AnswerLevel.L2, "정확한 정의가 부족함");
        });
        String finished = saveFinished(CompanyTier.SME, hoursAgo(1), 72, true, AnswerLevel.L3, AnswerLevel.L1);

        // IN_PROGRESS: 수준은 보이고, score/feedback/better/result는 null 그대로
        getJson("/api/interviews/" + inProgress)
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.passScore").value(70))
                .andExpect(jsonPath("$.questions[0].answerLevel").value("L2"))
                .andExpect(jsonPath("$.questions[0].answerGap").value("정확한 정의가 부족함"))
                .andExpect(jsonPath("$.questions[0].score").isEmpty())
                .andExpect(jsonPath("$.questions[0].feedback").isEmpty())
                .andExpect(jsonPath("$.questions[0].better").isEmpty())
                .andExpect(jsonPath("$.questions[1].answerLevel").isEmpty())
                .andExpect(jsonPath("$.result").isEmpty());

        getJson("/api/interviews/" + finished)
                .andExpect(jsonPath("$.status").value("FINISHED"))
                .andExpect(jsonPath("$.passScore").value(70))
                .andExpect(jsonPath("$.questions[0].answerLevel").value("L3"))
                .andExpect(jsonPath("$.questions[1].answerLevel").value("L1"))
                .andExpect(jsonPath("$.questions[1].answerGap").value("gap2"))
                .andExpect(jsonPath("$.questions[0].score").value(7))
                .andExpect(jsonPath("$.questions[0].feedback").value("피드백1"))
                .andExpect(jsonPath("$.questions[0].better").value("개선1"))
                .andExpect(jsonPath("$.result.total").value(72))
                .andExpect(jsonPath("$.result.pass").value(true))
                .andExpect(jsonPath("$.result.strengths[0]").value("강점"));
    }

    @Test
    void detail_singleQuery_noNPlusOne() throws Exception {
        String id = saveFinished(CompanyTier.LARGE, hoursAgo(1), 80, true,
                AnswerLevel.L3, AnswerLevel.L2, AnswerLevel.L4);
        Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        assertThat(stats.isStatisticsEnabled()).isTrue();
        stats.clear();

        getJson("/api/interviews/" + id)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.questions.length()").value(3));

        assertThat(stats.getPrepareStatementCount()).as("면접+질문 fetch join 1번").isEqualTo(1);
        assertThat(stats.getCollectionFetchCount()).as("질문 컬렉션 지연 로딩 없음").isZero();
        assertThat(stats.getEntityFetchCount()).isZero();
    }

    @Test
    void detail_unknown_returns404() throws Exception {
        getJson("/api/interviews/no-such-id")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("INTERVIEW_NOT_FOUND"));
    }

    // ===== 통계 =====

    @Test
    void stats_llmGroupsByDayAndOp() throws Exception {
        LocalDateTime today = LocalDate.now().atTime(0, 30);
        LocalDateTime yesterday = today.minusDays(1);
        saveLlmLog(today, "answer", 100, 20, 300, true, false);
        saveLlmLog(today.plusMinutes(5), "answer", 200, 40, 500, false, false);
        saveLlmLog(today, "reevaluate", 1000, 600, 4000, true, true);
        saveLlmLog(yesterday, "start", 1100, 2000, 9000, true, false);
        saveLlmLog(today.minusDays(7), "start", 1, 1, 1, true, false); // days=7 범위 밖

        getJson("/api/admin/stats/llm?days=7")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days").value(7))
                .andExpect(jsonPath("$.from").value(LocalDate.now().minusDays(6).toString()))
                .andExpect(jsonPath("$.rows.length()").value(3))
                // 날짜 내림차순 → op 오름차순
                .andExpect(jsonPath("$.rows[0].date").value(LocalDate.now().toString()))
                .andExpect(jsonPath("$.rows[0].op").value("answer"))
                .andExpect(jsonPath("$.rows[0].calls").value(2))
                .andExpect(jsonPath("$.rows[0].inTok").value(300))
                .andExpect(jsonPath("$.rows[0].outTok").value(60))
                .andExpect(jsonPath("$.rows[0].avgMs").value(400.0))
                .andExpect(jsonPath("$.rows[0].failures").value(1))
                .andExpect(jsonPath("$.rows[0].truncated").value(0))
                .andExpect(jsonPath("$.rows[1].op").value("reevaluate"))
                .andExpect(jsonPath("$.rows[1].truncated").value(1))
                .andExpect(jsonPath("$.rows[2].date").value(LocalDate.now().minusDays(1).toString()))
                .andExpect(jsonPath("$.rows[2].op").value("start"))
                .andExpect(jsonPath("$.rows[2].calls").value(1));

        getJson("/api/admin/stats/llm?days=8").andExpect(jsonPath("$.rows.length()").value(4));
        getJson("/api/admin/stats/llm?days=0")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
        getJson("/api/admin/stats/llm?days=91").andExpect(status().isBadRequest());
    }

    @Test
    void stats_interviewsGroupedByTier() throws Exception {
        // SME: 완료 2건(80 합격 / 50 불합격) + 진행 중 1건(꼬리질문 1개)
        saveFinished(CompanyTier.SME, hoursAgo(5), 80, true, AnswerLevel.L3, AnswerLevel.L2, AnswerLevel.L1);
        saveFinished(CompanyTier.SME, hoursAgo(4), 50, false, AnswerLevel.L0);
        saveInterview(CompanyTier.SME, hoursAgo(3), i -> {
            i.answer("q1", ANSWER);
            i.assessAnswer("q1", AnswerLevel.L1, "용어만");
            i.insertFollowUpAfter("q1", "q1-f", "기술", "꼬리질문", "의도");
        });
        // LARGE: 완료 1건, 꼬리질문 2개
        saveInterview(CompanyTier.LARGE, hoursAgo(2), i -> {
            for (int n = 1; n <= 3; n++) {
                i.answer("q" + n, ANSWER);
                i.assessAnswer("q" + n, AnswerLevel.L2, "gap");
            }
            i.insertFollowUpAfter("q1", "q1-f", "기술", "꼬리1", "의도");
            i.insertFollowUpAfter("q2", "q2-f", "기술", "꼬리2", "의도");
            i.answer("q1-f", ANSWER);
            i.answer("q2-f", ANSWER);
            i.startEvaluating(LocalDateTime.now(), Duration.ofMinutes(3));
            i.finish(65, false, "요약", List.of(), List.of(), List.of());
        });
        // 기간 밖 (days=30)
        saveFinished(CompanyTier.SME, LocalDateTime.now().minusDays(40), 100, true, AnswerLevel.L4);

        getJson("/api/admin/stats/interviews?days=30")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days").value(30))
                .andExpect(jsonPath("$.tiers.length()").value(CompanyTier.values().length))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].interviews").value(3))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].finished").value(2))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].avgTotal").value(65.0))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].passRate").value(0.5))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].avgFollowUps").value(0.33))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].classifiedAnswers").value(5))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].levelDistribution.L0").value(0.2))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].levelDistribution.L1").value(0.4))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].levelDistribution.L2").value(0.2))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].levelDistribution.L3").value(0.2))
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].levelDistribution.L4").value(0.0))
                .andExpect(jsonPath("$.tiers[?(@.tier=='LARGE')].interviews").value(1))
                .andExpect(jsonPath("$.tiers[?(@.tier=='LARGE')].avgTotal").value(65.0))
                .andExpect(jsonPath("$.tiers[?(@.tier=='LARGE')].passRate").value(0.0))
                .andExpect(jsonPath("$.tiers[?(@.tier=='LARGE')].avgFollowUps").value(2.0))
                .andExpect(jsonPath("$.tiers[?(@.tier=='LARGE')].levelDistribution.L2").value(1.0))
                // 면접 없는 tier
                .andExpect(jsonPath("$.tiers[?(@.tier=='MID')].interviews").value(0))
                .andExpect(jsonPath("$.tiers[?(@.tier=='MID')].avgTotal").value(org.hamcrest.Matchers.contains(
                        org.hamcrest.Matchers.nullValue())))
                .andExpect(jsonPath("$.tiers[?(@.tier=='MID')].avgFollowUps").value(0.0));

        getJson("/api/admin/stats/interviews?days=366").andExpect(status().isBadRequest());
        getJson("/api/admin/stats/interviews?days=0").andExpect(status().isBadRequest());
    }

    // ===== 분야 필터 (5-1d) =====

    private String saveWithCompany(String companyId, LocalDateTime createdAt) {
        String id = tx.execute(status -> {
            InterviewContext base = ctx(CompanyTier.SME);
            Interview i = Interview.create(companyId == null ? base : base.withCompany(companyId, CompanyTier.SME, "회사"));
            i.addQuestion("q1", "기술", "질문1", "의도1");
            return interviewRepository.save(i).getId();
        });
        jdbc.update("UPDATE interview SET created_at = ? WHERE id = ?", Timestamp.valueOf(createdAt), id);
        return id;
    }

    @Test
    void historyFiltersByDomain() throws Exception {
        String chip = saveWithCompany("embedded-sme", hoursAgo(3));
        String core = saveWithCompany("embedded-large", hoursAgo(2));
        saveWithCompany("data-ai-sme", hoursAgo(1));
        saveWithCompany(null, hoursAgo(4)); // 빠른 모드

        getJson("/api/admin/interviews?domain=EMBEDDED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].id").value(core))
                .andExpect(jsonPath("$.content[1].id").value(chip))
                .andExpect(jsonPath("$.content[0].companyId").value("embedded-large"))
                .andExpect(jsonPath("$.content[0].domain").value("EMBEDDED"));
        getJson("/api/admin/interviews?domain=GAME").andExpect(jsonPath("$.totalElements").value(0));
        getJson("/api/admin/interviews?domain=EMBEDDED&tier=LARGE").andExpect(jsonPath("$.totalElements").value(0));
        getJson("/api/admin/interviews").andExpect(jsonPath("$.totalElements").value(4))
                .andExpect(jsonPath("$.content[3].domain").isEmpty());
        getJson("/api/admin/interviews?domain=COBOL").andExpect(status().isBadRequest());
        getJson("/api/interviews/" + chip)
                .andExpect(jsonPath("$.context.companyId").value("embedded-sme"))
                .andExpect(jsonPath("$.context.domain").value("EMBEDDED"))
                .andExpect(jsonPath("$.context.regionId").value("guro"));
    }

    @Test
    void historyFiltersByRegion() throws Exception {
        String chip = saveWithCompany("embedded-sme", hoursAgo(3)); // 구로
        String data = saveWithCompany("data-ai-sme", hoursAgo(2)); // 판교
        String fresh = saveWithCompany("giheung-embedded-large-1", hoursAgo(1)); // 기흥 (새 회사)
        saveWithCompany(null, hoursAgo(4)); // 빠른 모드

        getJson("/api/admin/interviews?region=guro")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(chip))
                .andExpect(jsonPath("$.content[0].regionId").value("guro"));
        getJson("/api/admin/interviews?region=pangyo")
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(data));
        getJson("/api/admin/interviews?region=giheung&domain=EMBEDDED")
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(fresh));
        getJson("/api/admin/interviews?region=giheung&domain=GAME").andExpect(jsonPath("$.totalElements").value(0));
        getJson("/api/admin/interviews?region=busan").andExpect(jsonPath("$.totalElements").value(0));
        getJson("/api/admin/interviews?region=atlantis").andExpect(status().isBadRequest());
    }

    // ===== 관리자 이력 필터·페이지 (6-A) =====

    @Test
    void adminInterviewListFiltersAndPaginates() throws Exception {
        LocalDate today = LocalDate.now();
        String chipOld = saveWithCompany("embedded-sme", today.minusDays(10).atTime(9, 0)); // 구로
        String chipNew = saveWithCompany("embedded-sme", today.minusDays(2).atTime(9, 0));
        String data = saveWithCompany("data-ai-sme", today.minusDays(2).atTime(10, 0)); // 판교
        String quick = saveWithCompany(null, today.atStartOfDay().plusMinutes(1)); // 빠른 모드, 오늘

        // 회사
        getJson("/api/admin/interviews?companyId=embedded-sme")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].id").value(chipNew))
                .andExpect(jsonPath("$.content[1].id").value(chipOld));
        getJson("/api/admin/interviews?companyId=embedded-sme&region=pangyo").andExpect(jsonPath("$.totalElements").value(0));
        getJson("/api/admin/interviews?companyId=embedded-sme&region=guro&domain=EMBEDDED")
                .andExpect(jsonPath("$.totalElements").value(2));
        getJson("/api/admin/interviews?companyId=no-such-company")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));

        // 날짜 (생성일, 양끝 포함)
        String twoDaysAgo = today.minusDays(2).toString();
        getJson("/api/admin/interviews?from=" + twoDaysAgo + "&to=" + twoDaysAgo)
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].id").value(data))
                .andExpect(jsonPath("$.content[1].id").value(chipNew));
        getJson("/api/admin/interviews?from=" + today).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(quick));
        getJson("/api/admin/interviews?to=" + today.minusDays(3)).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(chipOld));
        getJson("/api/admin/interviews?from=" + today.minusDays(3) + "&companyId=embedded-sme")
                .andExpect(jsonPath("$.totalElements").value(1));
        getJson("/api/admin/interviews?from=" + today + "&to=" + today.minusDays(1)).andExpect(status().isBadRequest());
        getJson("/api/admin/interviews?from=2026-13-01").andExpect(status().isBadRequest());

        // 페이지: 기본 20개, 25개면 2페이지
        for (int n = 0; n < 21; n++) {
            saveWithCompany("data-ai-sme", today.minusDays(5).atTime(8, 0).plusMinutes(n));
        }
        getJson("/api/admin/interviews")
                .andExpect(jsonPath("$.size").value(20))
                .andExpect(jsonPath("$.content.length()").value(20))
                .andExpect(jsonPath("$.totalElements").value(25))
                .andExpect(jsonPath("$.totalPages").value(2));
        getJson("/api/admin/interviews?page=1")
                .andExpect(jsonPath("$.content.length()").value(5))
                .andExpect(jsonPath("$.content[4].id").value(chipOld));
        getJson("/api/admin/interviews?region=pangyo&page=1&size=10")
                .andExpect(jsonPath("$.totalElements").value(22))
                .andExpect(jsonPath("$.content.length()").value(10));
    }

    @Test
    void adminStatsGroupByRegionAndDomain() throws Exception {
        // 구로·임베디드: 완료 80 합격 + 완료 40 불합격, 판교·데이터: 진행 중 1, 빠른 모드 완료 1(지역·분야 집계 제외)
        saveFinishedWithCompany("embedded-sme", 80, true);
        saveFinishedWithCompany("embedded-sme", 40, false);
        saveWithCompany("data-ai-sme", hoursAgo(1));
        saveFinished(CompanyTier.SME, hoursAgo(2), 90, true);

        getJson("/api/admin/stats/interviews?days=30")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.regions.length()").value(7))
                .andExpect(jsonPath("$.regions[?(@.key=='guro')].label").value("구로·가산"))
                .andExpect(jsonPath("$.regions[?(@.key=='guro')].interviews").value(2))
                .andExpect(jsonPath("$.regions[?(@.key=='guro')].finished").value(2))
                .andExpect(jsonPath("$.regions[?(@.key=='guro')].avgTotal").value(60.0))
                .andExpect(jsonPath("$.regions[?(@.key=='guro')].passRate").value(0.5))
                .andExpect(jsonPath("$.regions[?(@.key=='pangyo')].interviews").value(1))
                .andExpect(jsonPath("$.regions[?(@.key=='pangyo')].finished").value(0))
                .andExpect(jsonPath("$.regions[?(@.key=='pangyo')].passRate").value(org.hamcrest.Matchers.contains(
                        org.hamcrest.Matchers.nullValue())))
                .andExpect(jsonPath("$.regions[?(@.key=='busan')].interviews").value(0))
                .andExpect(jsonPath("$.domains.length()").value(CompanyDomain.values().length))
                .andExpect(jsonPath("$.domains[?(@.key=='EMBEDDED')].label").value("임베디드·시스템"))
                .andExpect(jsonPath("$.domains[?(@.key=='EMBEDDED')].interviews").value(2))
                .andExpect(jsonPath("$.domains[?(@.key=='EMBEDDED')].avgTotal").value(60.0))
                .andExpect(jsonPath("$.domains[?(@.key=='DATA_AI')].interviews").value(1))
                // tier 집계는 빠른 모드 포함 전체
                .andExpect(jsonPath("$.tiers[?(@.tier=='SME')].interviews").value(4));
    }

    @Test
    @WithAnonymousUser
    void oldStatsAndListPathsReturn404() throws Exception {
        for (String path : List.of("/api/interviews", "/api/interviews?page=0&size=10", "/api/stats/llm",
                "/api/stats/interviews", "/api/stats/llm?days=7")) {
            getJson(path)
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        // 새 경로는 로그인이 필요하다
        getJson("/api/admin/interviews").andExpect(status().isUnauthorized());
        getJson("/api/admin/stats/llm").andExpect(status().isUnauthorized());
        getJson("/api/admin/stats/interviews").andExpect(status().isUnauthorized());
    }

    private void saveFinishedWithCompany(String companyId, int total, boolean pass) {
        tx.execute(status -> {
            Interview i = Interview.create(ctx(CompanyTier.SME).withCompany(companyId, CompanyTier.SME, "회사"));
            i.addQuestion("q1", "기술", "질문1", "의도1");
            i.answer("q1", ANSWER);
            i.startEvaluating(LocalDateTime.now(), Duration.ofMinutes(3));
            i.finish(total, pass, "요약", List.of(), List.of(), List.of(new QuestionEvaluation("q1", 7, "f", "b")));
            return interviewRepository.save(i).getId();
        });
    }
}
