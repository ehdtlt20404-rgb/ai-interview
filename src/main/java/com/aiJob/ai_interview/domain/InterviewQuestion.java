package com.aiJob.ai_interview.domain;

import com.aiJob.ai_interview.exception.AlreadyAnsweredException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 면접 질문 1개 (꼬리질문 포함). 상태 변경은 Interview를 통해서만 한다. */
@Entity
@Table(name = "interview_question")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class InterviewQuestion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "interview_id", nullable = false)
    private Interview interview;

    /** 출제 순서 (꼬리질문은 부모 바로 뒤) */
    @Column(nullable = false)
    private int seq;

    @Column(nullable = false, length = 20)
    private String qid;

    @Column(nullable = false, length = 10)
    private String category;

    @Column(nullable = false, length = 500)
    private String question;

    @Column(length = 200)
    private String intent;

    @Column(nullable = false)
    private boolean follow;

    @Column(length = 20)
    private String parentQid;

    @Column(columnDefinition = "TEXT")
    private String answer;

    private LocalDateTime answeredAt;

    /** LLM이 분류한 답변 수준 (서버 필터에 걸린 짧은·회피 답변은 L0, 꼬리질문 답변은 분류 안 함) */
    @Enumerated(EnumType.STRING)
    @Column(length = 2)
    private AnswerLevel answerLevel;

    @Column(length = 200)
    private String answerGap;

    private Integer score;

    @Column(columnDefinition = "TEXT")
    private String feedback;

    @Column(columnDefinition = "TEXT")
    private String better;

    InterviewQuestion(Interview interview, int seq, String qid, String category, String question,
                      String intent, boolean follow, String parentQid) {
        this.interview = interview;
        this.seq = seq;
        this.qid = qid;
        this.category = category;
        this.question = question;
        this.intent = intent;
        this.follow = follow;
        this.parentQid = parentQid;
    }

    public boolean isAnswered() {
        return answeredAt != null;
    }

    void recordAnswer(String text, LocalDateTime at) {
        if (isAnswered()) {
            throw new AlreadyAnsweredException("이미 답변한 질문입니다: " + qid);
        }
        this.answer = text;
        this.answeredAt = at;
    }

    void assess(AnswerLevel level, String gap) {
        this.answerLevel = level;
        this.answerGap = gap == null ? null : (gap.length() > 200 ? gap.substring(0, 200) : gap);
    }

    void shiftSeq() {
        this.seq++;
    }

    void evaluate(int score, String feedback, String better) {
        this.score = score;
        this.feedback = feedback;
        this.better = better;
    }
}
