package com.aiJob.ai_interview.domain;

import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.JobFamily;
import com.aiJob.ai_interview.dto.Level;
import com.aiJob.ai_interview.exception.InterviewAlreadyFinishedException;
import com.aiJob.ai_interview.exception.InterviewIncompleteException;
import com.aiJob.ai_interview.exception.InterviewNotInProgressException;
import com.aiJob.ai_interview.exception.QuestionNotFoundException;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 면접 1회. 질문/답변/평가 상태 변경은 이 엔티티의 메서드로만 한다. */
@Entity
@Table(name = "interview")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Interview {

    @Id
    @Column(length = 36)
    private String id;

    @Column(nullable = false, length = 50)
    private String role;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private JobFamily jobFamily;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CompanyTier companyTier;

    /** 직군 공통 역량 키워드 (IT는 기술 스택) */
    @Column(columnDefinition = "TEXT")
    @Convert(converter = StringListJsonConverter.class)
    private List<String> skills = new ArrayList<>();

    @Column(length = 30)
    private String companyName;

    /** 회사 카탈로그 id (빠른 모드면 null) */
    @Column(length = 50)
    private String companyId;

    @Column(nullable = false)
    private boolean includeAiQuestion;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Career career;

    @Enumerated(EnumType.STRING)
    @Column(name = "interview_type", nullable = false, length = 20)
    private InterviewType interviewType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Level level;

    /** 기본 질문 수 (꼬리질문 제외) */
    @Column(nullable = false)
    private int questionCount;

    @Column(columnDefinition = "TEXT")
    private String resume;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private InterviewStatus status;

    private Integer total;

    private Boolean pass;

    @Column(columnDefinition = "TEXT")
    private String summary;

    @Column(columnDefinition = "TEXT")
    @Convert(converter = StringListJsonConverter.class)
    private List<String> strengths = new ArrayList<>();

    @Column(columnDefinition = "TEXT")
    @Convert(converter = StringListJsonConverter.class)
    private List<String> weaknesses = new ArrayList<>();

    /** 낙관적 락. null이면 신규(persist) */
    @Version
    private Long version;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    private LocalDateTime finishedAt;

    /** 마지막 평가 시작 시각. stale EVALUATING 판단과, 늦게 끝난 이전 평가 결과를 버리는 데 쓴다 */
    private LocalDateTime evaluatingStartedAt;

    @OneToMany(mappedBy = "interview", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("seq ASC")
    private List<InterviewQuestion> questions = new ArrayList<>();

    public static Interview create(InterviewContext ctx) {
        Interview interview = new Interview();
        interview.id = UUID.randomUUID().toString();
        interview.role = Objects.requireNonNull(ctx.role(), "role");
        interview.jobFamily = Objects.requireNonNull(ctx.jobFamily(), "jobFamily");
        interview.companyTier = Objects.requireNonNull(ctx.companyTier(), "companyTier");
        interview.career = Objects.requireNonNull(ctx.career(), "career");
        interview.interviewType = Objects.requireNonNull(ctx.type(), "interviewType");
        interview.level = Objects.requireNonNull(ctx.level(), "level");
        interview.questionCount = ctx.count();
        interview.skills = ctx.skills() == null ? new ArrayList<>() : new ArrayList<>(ctx.skills());
        interview.companyName = ctx.companyName();
        interview.companyId = ctx.companyId();
        interview.includeAiQuestion = ctx.aiQuestionEnabled();
        interview.resume = ctx.resume();
        interview.status = InterviewStatus.IN_PROGRESS;
        interview.createdAt = LocalDateTime.now();
        return interview;
    }

    public List<InterviewQuestion> getQuestions() {
        return Collections.unmodifiableList(questions);
    }

    public List<String> getSkills() {
        return Collections.unmodifiableList(skills);
    }

    /** DB에 저장된 값으로 면접 설정을 다시 만든다 (프롬프트 입력용) */
    public InterviewContext toContext() {
        return new InterviewContext(role, jobFamily, companyTier, career, interviewType, level, questionCount,
                List.copyOf(skills), companyName, includeAiQuestion, resume, companyId);
    }

    public List<String> getStrengths() {
        return Collections.unmodifiableList(strengths);
    }

    public List<String> getWeaknesses() {
        return Collections.unmodifiableList(weaknesses);
    }

    /** 기본 질문을 맨 뒤에 추가한다. */
    public InterviewQuestion addQuestion(String qid, String category, String question, String intent) {
        requireInProgress();
        requireNewQid(qid);
        InterviewQuestion q = new InterviewQuestion(this, nextSeq(), qid, category, question, intent, false, null);
        questions.add(q);
        return q;
    }

    /** 꼬리질문을 부모 바로 뒤(seq+1)에 넣고, 그 뒤 질문들의 seq를 1씩 민다. */
    public InterviewQuestion insertFollowUpAfter(String parentQid, String qid, String category,
                                                 String question, String intent) {
        requireInProgress();
        requireNewQid(qid);
        InterviewQuestion parent = findQuestion(parentQid);
        int parentSeq = parent.getSeq();
        for (InterviewQuestion q : questions) {
            if (q.getSeq() > parentSeq) {
                q.shiftSeq();
            }
        }
        InterviewQuestion followUp = new InterviewQuestion(
                this, parentSeq + 1, qid, category, question, intent, true, parentQid);
        int index = questions.indexOf(parent) + 1;
        questions.add(index, followUp);
        return followUp;
    }

    /** 답변 저장. 이미 답변한 질문이면 AlreadyAnsweredException. */
    public InterviewQuestion answer(String qid, String text) {
        requireInProgress();
        InterviewQuestion q = findQuestion(qid);
        q.recordAnswer(text, LocalDateTime.now());
        return q;
    }

    /** 답변 수준 분류 결과 저장. 답변한 질문에만 기록한다 (gap은 200자로 자름). */
    public void assessAnswer(String qid, AnswerLevel level, String gap) {
        InterviewQuestion q = findQuestion(qid);
        if (!q.isAnswered()) {
            throw new IllegalStateException("답변 전 질문은 수준을 기록할 수 없습니다: " + qid);
        }
        q.assess(level, gap);
    }

    /**
     * IN_PROGRESS / FAILED(재평가) / stale EVALUATING → EVALUATING, 평가 시작 시각을 now로 기록.
     * <ul>
     *   <li>FINISHED, 또는 시작한 지 staleAfter 이내인 EVALUATING → InterviewAlreadyFinishedException</li>
     *   <li>미답변 질문이 있으면 InterviewIncompleteException</li>
     * </ul>
     */
    public void startEvaluating(LocalDateTime now, Duration staleAfter) {
        if (status == InterviewStatus.FINISHED
                || (status == InterviewStatus.EVALUATING && !isStaleEvaluating(now, staleAfter))) {
            throw new InterviewAlreadyFinishedException("이미 평가 중이거나 완료된 면접입니다 (현재 " + status + ")");
        }
        long unanswered = questions.stream().filter(q -> !q.isAnswered()).count();
        if (unanswered > 0) {
            throw new InterviewIncompleteException("미답변 질문이 " + unanswered + "개 남아 있습니다");
        }
        this.status = InterviewStatus.EVALUATING;
        this.evaluatingStartedAt = now;
    }

    /** EVALUATING인데 시작 시각이 없거나 staleAfter보다 오래됨 (평가 요청이 중간에 죽은 것으로 본다) */
    public boolean isStaleEvaluating(LocalDateTime now, Duration staleAfter) {
        return status == InterviewStatus.EVALUATING
                && (evaluatingStartedAt == null || !evaluatingStartedAt.plus(staleAfter).isAfter(now));
    }

    /** EVALUATING → FINISHED. 문항 평가는 qid로 매칭하고, 없는 qid는 무시한다. */
    public void finish(int total, boolean pass, String summary, List<String> strengths,
                       List<String> weaknesses, List<QuestionEvaluation> evaluations) {
        requireStatus(InterviewStatus.EVALUATING);
        this.total = total;
        this.pass = pass;
        this.summary = summary;
        this.strengths = strengths == null ? new ArrayList<>() : new ArrayList<>(strengths);
        this.weaknesses = weaknesses == null ? new ArrayList<>() : new ArrayList<>(weaknesses);
        if (evaluations != null) {
            for (QuestionEvaluation e : evaluations) {
                questions.stream()
                        .filter(q -> q.getQid().equals(e.qid()))
                        .findFirst()
                        .ifPresent(q -> q.evaluate(e.score(), e.feedback(), e.better()));
            }
        }
        this.status = InterviewStatus.FINISHED;
        this.finishedAt = LocalDateTime.now();
    }

    /** EVALUATING → FAILED (LLM 평가 실패). */
    public void fail() {
        requireStatus(InterviewStatus.EVALUATING);
        this.status = InterviewStatus.FAILED;
    }

    public long followUpCount() {
        return questions.stream().filter(InterviewQuestion::isFollow).count();
    }

    public boolean hasQuestion(String qid) {
        return questions.stream().anyMatch(q -> q.getQid().equals(qid));
    }

    public InterviewQuestion findQuestion(String qid) {
        return questions.stream()
                .filter(q -> q.getQid().equals(qid))
                .findFirst()
                .orElseThrow(() -> new QuestionNotFoundException("질문을 찾을 수 없습니다"));
    }

    private int nextSeq() {
        return questions.stream().mapToInt(InterviewQuestion::getSeq).max().orElse(0) + 1;
    }

    private void requireNewQid(String qid) {
        if (hasQuestion(qid)) {
            throw new IllegalArgumentException("이미 존재하는 qid입니다: " + qid);
        }
    }

    private void requireInProgress() {
        requireStatus(InterviewStatus.IN_PROGRESS);
    }

    private void requireStatus(InterviewStatus expected) {
        if (status != expected) {
            throw new InterviewNotInProgressException(
                    "면접 상태가 " + expected + "가 아닙니다 (현재 " + status + ")");
        }
    }
}
