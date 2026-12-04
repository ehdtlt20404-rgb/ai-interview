package com.aiJob.ai_interview.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param passScore 합격 기준 총점. total >= passScore 이면 합격 (기본 70)
 */
@ConfigurationProperties(prefix = "interview")
public record InterviewProperties(@DefaultValue("70") int passScore) {
}
