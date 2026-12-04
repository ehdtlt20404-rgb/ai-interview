package com.aiJob.ai_interview.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** LLM 호출 1건 기록 (비용·성능 추적). 원문 프롬프트/응답은 저장하지 않는다. */
@Entity
@Table(name = "llm_call_log")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LlmCallLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 36)
    private String interviewId;

    @Column(length = 20)
    private String op;

    @Column(length = 50)
    private String model;

    private Integer inTok;
    private Integer outTok;
    private Integer maxTok;
    private Integer ms;
    private Integer retry;
    private Boolean ok;
    private Boolean truncated;
    private LocalDateTime createdAt;

    public static LlmCallLog of(String interviewId, String op, String model, int inTok, int outTok,
                                int maxTok, int ms, int retry, boolean ok, boolean truncated) {
        LlmCallLog log = new LlmCallLog();
        log.interviewId = interviewId;
        log.op = op;
        log.model = model;
        log.inTok = inTok;
        log.outTok = outTok;
        log.maxTok = maxTok;
        log.ms = ms;
        log.retry = retry;
        log.ok = ok;
        log.truncated = truncated;
        log.createdAt = LocalDateTime.now();
        return log;
    }
}
