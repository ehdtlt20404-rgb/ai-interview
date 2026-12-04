package com.aiJob.ai_interview.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.JobFamily;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.Level;
import com.aiJob.ai_interview.exception.AlreadyAnsweredException;
import com.aiJob.ai_interview.exception.InterviewAlreadyFinishedException;
import com.aiJob.ai_interview.exception.InterviewIncompleteException;
import com.aiJob.ai_interview.exception.InterviewNotInProgressException;
import com.aiJob.ai_interview.exception.QuestionNotFoundException;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;

class InterviewTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 4, 15, 0);
    private static final Duration TIMEOUT = Duration.ofMinutes(3);

    private Interview newInterview() {
        Interview interview = Interview.create(new InterviewContext("백엔드", JobFamily.IT, CompanyTier.SME, Career.NEW, InterviewType.TECH, Level.NORMAL, 2, List.of("Java"), null, false, null));
        interview.addQuestion("q1", "기술", "질문1", "의도1");
        interview.addQuestion("q2", "기술", "질문2", "의도2");
        return interview;
    }

    @Test
    void answer_alreadyAnswered_throws() {
        Interview interview = newInterview();
        interview.answer("q1", "첫 답변");

        assertThatThrownBy(() -> interview.answer("q1", "두 번째 답변"))
                .isInstanceOf(AlreadyAnsweredException.class);
        assertThat(interview.findQuestion("q1").getAnswer()).isEqualTo("첫 답변");
    }

    @Test
    void answer_unknownQid_throws() {
        Interview interview = newInterview();

        assertThatThrownBy(() -> interview.answer("q9", "답변"))
                .isInstanceOf(QuestionNotFoundException.class);
    }

    @Test
    void startEvaluating_withUnanswered_throws() {
        Interview interview = newInterview();
        interview.answer("q1", "답변");

        assertThatThrownBy(() -> interview.startEvaluating(NOW, TIMEOUT))
                .isInstanceOf(InterviewIncompleteException.class);
        assertThat(interview.getStatus()).isEqualTo(InterviewStatus.IN_PROGRESS);
    }

    @Test
    void startEvaluating_notInProgress_throws() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");
        interview.startEvaluating(NOW, TIMEOUT);

        assertThatThrownBy(() -> interview.startEvaluating(NOW, TIMEOUT))
                .as("EVALUATING 중 재요청")
                .isInstanceOf(InterviewAlreadyFinishedException.class);
        assertThat(interview.getStatus()).isEqualTo(InterviewStatus.EVALUATING);

        interview.finish(70, true, "요약", List.of(), List.of(), List.of());
        assertThatThrownBy(() -> interview.startEvaluating(NOW, TIMEOUT))
                .as("FINISHED 후 재요청")
                .isInstanceOf(InterviewAlreadyFinishedException.class);
    }

    @Test
    void startEvaluating_fromFailed_allowed() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");
        interview.startEvaluating(NOW, TIMEOUT);
        interview.fail();

        interview.startEvaluating(NOW, TIMEOUT);

        assertThat(interview.getStatus()).isEqualTo(InterviewStatus.EVALUATING);
    }

    @Test
    void startEvaluating_recordsStartedAt() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");

        interview.startEvaluating(NOW, TIMEOUT);

        assertThat(interview.getEvaluatingStartedAt()).isEqualTo(NOW);
    }

    @Test
    void startEvaluating_staleEvaluating_allowedAndRestamped() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");
        interview.startEvaluating(NOW, TIMEOUT);

        LocalDateTime later = NOW.plus(TIMEOUT);
        assertThat(interview.isStaleEvaluating(later, TIMEOUT)).as("timeout 경과 시점부터 stale").isTrue();
        interview.startEvaluating(later, TIMEOUT);

        assertThat(interview.getStatus()).isEqualTo(InterviewStatus.EVALUATING);
        assertThat(interview.getEvaluatingStartedAt()).isEqualTo(later);
    }

    @Test
    void startEvaluating_recentEvaluating_throws() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");
        interview.startEvaluating(NOW, TIMEOUT);

        LocalDateTime justBefore = NOW.plus(TIMEOUT).minusSeconds(1);
        assertThatThrownBy(() -> interview.startEvaluating(justBefore, TIMEOUT))
                .isInstanceOf(InterviewAlreadyFinishedException.class);
        assertThat(interview.getEvaluatingStartedAt()).isEqualTo(NOW);
    }

    @Test
    void answer_notInProgress_throws() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");
        interview.startEvaluating(NOW, TIMEOUT);

        assertThatThrownBy(() -> interview.answer("q1", "또 답변"))
                .isInstanceOf(InterviewNotInProgressException.class);
    }

    @Test
    void finish_appliesEvaluationsByQid() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");
        interview.startEvaluating(NOW, TIMEOUT);

        interview.finish(75, true, "요약", List.of("강점"), List.of("약점"), List.of(
                new QuestionEvaluation("q2", 8, "피드백2", "개선2"),
                new QuestionEvaluation("q1", 6, "피드백1", "개선1")));

        assertThat(interview.getStatus()).isEqualTo(InterviewStatus.FINISHED);
        assertThat(interview.getFinishedAt()).isNotNull();
        assertThat(interview.findQuestion("q1").getScore()).isEqualTo(6);
        assertThat(interview.findQuestion("q2").getFeedback()).isEqualTo("피드백2");
    }

    @Test
    void fail_fromEvaluating_setsFailed() {
        Interview interview = newInterview();
        interview.answer("q1", "답변1");
        interview.answer("q2", "답변2");
        interview.startEvaluating(NOW, TIMEOUT);

        interview.fail();

        assertThat(interview.getStatus()).isEqualTo(InterviewStatus.FAILED);
    }

    @Test
    void insertFollowUpAfter_duplicateQid_throws() {
        Interview interview = newInterview();

        assertThatThrownBy(() -> interview.insertFollowUpAfter("q1", "q2", "기술", "꼬리", null))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
