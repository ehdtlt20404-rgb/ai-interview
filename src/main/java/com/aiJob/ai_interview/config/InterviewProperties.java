package com.aiJob.ai_interview.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param passScore         합격 기준 총점. total >= passScore 이면 합격 (기본 70)
 * @param evaluatingTimeout EVALUATING이 이 시간보다 오래되면 평가 요청이 중단된 것(stale)으로 보고 재평가를 허용 (기본 3분)
 */
@ConfigurationProperties(prefix = "interview")
public record InterviewProperties(
        @DefaultValue("70") int passScore,
        @DefaultValue("3m") Duration evaluatingTimeout
) {
}
