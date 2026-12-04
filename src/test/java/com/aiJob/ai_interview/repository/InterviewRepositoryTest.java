package com.aiJob.ai_interview.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.aiJob.ai_interview.domain.Interview;
import com.aiJob.ai_interview.domain.InterviewQuestion;
import com.aiJob.ai_interview.domain.LlmCallLog;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.JobFamily;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.Level;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ActiveProfiles("test")
class InterviewRepositoryTest {

    @Autowired
    private InterviewRepository interviewRepository;

    @Autowired
    private LlmCallLogRepository llmCallLogRepository;

    @Autowired
    private TestEntityManager em;

    @Autowired
    private Flyway flyway;

    private Interview newInterview(String... qids) {
        Interview interview = Interview.create(new InterviewContext("백엔드", JobFamily.IT, CompanyTier.SI, Career.Y1_3,
                InterviewType.MIX, Level.STRICT, qids.length, List.of("Java", "MyBatis"), "에이컴퍼니", true, "이력"));
        for (String qid : qids) {
            interview.addQuestion(qid, "기술", "질문 " + qid, "의도 " + qid);
        }
        return interview;
    }

    private Interview reload(String id) {
        em.flush();
        em.clear();
        return interviewRepository.findWithQuestionsById(id).orElseThrow();
    }

    private List<String> qidsOf(Interview interview) {
        return interview.getQuestions().stream().map(InterviewQuestion::getQid).toList();
    }

    @Test
    void save_interviewWithQuestions_cascades() {
        Interview saved = interviewRepository.save(newInterview("q1", "q2", "q3"));

        Interview found = reload(saved.getId());

        assertThat(found.getQuestions()).hasSize(3);
        assertThat(found.getQuestions()).allSatisfy(q -> assertThat(q.getId()).isNotNull());
        assertThat(found.getVersion()).isZero();
        assertThat(found.getCareer()).isEqualTo(Career.Y1_3);
        assertThat(found.getCompanyTier()).isEqualTo(CompanyTier.SI);
        assertThat(found.getJobFamily()).isEqualTo(JobFamily.IT);
        assertThat(found.getSkills()).containsExactly("Java", "MyBatis");
        assertThat(found.getCompanyName()).isEqualTo("에이컴퍼니");
        assertThat(found.isIncludeAiQuestion()).isTrue();
        Object career = em.getEntityManager()
                .createNativeQuery("select career from interview where id = ?1")
                .setParameter(1, saved.getId())
                .getSingleResult();
        assertThat(career).isEqualTo("Y1_3");
    }

    @Test
    void findWithQuestionsById_orderedBySeq() {
        Interview saved = interviewRepository.save(newInterview("q1", "q2", "q3"));

        Interview found = reload(saved.getId());

        assertThat(qidsOf(found)).containsExactly("q1", "q2", "q3");
        assertThat(found.getQuestions()).extracting(InterviewQuestion::getSeq).containsExactly(1, 2, 3);
    }

    @Test
    void insertFollowUpAfter_shiftsFollowingSeq() {
        Interview saved = interviewRepository.save(newInterview("q1", "q2", "q3"));
        Interview loaded = reload(saved.getId());

        loaded.insertFollowUpAfter("q2", "q2-f", "기술", "꼬리질문", "꼬리 의도");
        Interview found = reload(loaded.getId());

        assertThat(qidsOf(found)).containsExactly("q1", "q2", "q2-f", "q3");
        assertThat(found.getQuestions()).extracting(InterviewQuestion::getSeq).containsExactly(1, 2, 3, 4);
        InterviewQuestion followUp = found.findQuestion("q2-f");
        assertThat(followUp.isFollow()).isTrue();
        assertThat(followUp.getParentQid()).isEqualTo("q2");
        assertThat(found.followUpCount()).isEqualTo(1);
    }

    @Test
    void converter_listToJsonAndBack() {
        Interview interview = newInterview("q1");
        interview.answer("q1", "답변");
        interview.startEvaluating(java.time.LocalDateTime.now(), java.time.Duration.ofMinutes(3));
        interview.finish(80, true, "요약", List.of("원리 이해", "따옴표 \"포함\""), List.of(), List.of());
        interviewRepository.save(interview);

        Interview found = reload(interview.getId());

        assertThat(found.getStrengths()).containsExactly("원리 이해", "따옴표 \"포함\"");
        assertThat(found.getWeaknesses()).isEmpty();
        Object raw = em.getEntityManager()
                .createNativeQuery("select strengths from interview where id = ?1")
                .setParameter(1, interview.getId())
                .getSingleResult();
        assertThat(String.valueOf(raw)).isEqualTo("[\"원리 이해\",\"따옴표 \\\"포함\\\"\"]");
    }

    @Test
    void flyway_schemaValidatesAgainstEntities() {
        // ddl-auto=validate로 컨텍스트가 떴다면 Flyway 스키마와 엔티티 매핑이 일치한다
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("4");
        llmCallLogRepository.save(LlmCallLog.of("iv-1", "start", "model", 10, 20, 300, 100, 0, true, false));
        assertThat(interviewRepository.findAllByOrderByCreatedAtDesc(PageRequest.of(0, 10))).isEmpty();
        assertThat(llmCallLogRepository.count()).isEqualTo(1);
    }
}
