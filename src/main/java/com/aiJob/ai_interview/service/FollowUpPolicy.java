package com.aiJob.ai_interview.service;

import java.util.random.RandomGenerator;

import org.springframework.stereotype.Component;

import com.aiJob.ai_interview.config.FollowUpProperties;
import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.dto.CompanyTier;

/**
 * 꼬리질문 여부 결정 (서버 정책 표). LLM은 답변 수준만 분류하고, 여기서 tier별 표로 결정한다.
 * <ol>
 *   <li>L0 → 어떤 tier든 SKIP(LEVEL_NOT_TARGET)</li>
 *   <li>이미 사용한 꼬리질문 수 ≥ 상한 → SKIP(LIMIT)</li>
 *   <li>levels에 포함 → ASK</li>
 *   <li>L4이고 l4ProbeRate > 0 → 난수 &lt; rate면 ASK, 아니면 SKIP(PROBE_MISS)</li>
 *   <li>그 외 → SKIP(LEVEL_NOT_TARGET)</li>
 * </ol>
 */
@Component
public class FollowUpPolicy {

    public enum Reason { ASK, LEVEL_NOT_TARGET, LIMIT, PROBE_MISS }

    public record Decision(boolean ask, Reason reason) {
        static Decision asking() {
            return new Decision(true, Reason.ASK);
        }

        static Decision skip(Reason reason) {
            return new Decision(false, reason);
        }
    }

    private final FollowUpProperties properties;
    private final RandomGenerator random;

    public FollowUpPolicy(FollowUpProperties properties, RandomGenerator followUpRandom) {
        this.properties = properties;
        this.random = followUpRandom;
    }

    public Decision decide(CompanyTier tier, AnswerLevel level, long followUsed, int baseQuestionCount) {
        if (level == null || level == AnswerLevel.L0) {
            return Decision.skip(Reason.LEVEL_NOT_TARGET);
        }
        FollowUpProperties.TierPolicy policy = properties.of(tier);
        if (followUsed >= policy.limit(baseQuestionCount)) {
            return Decision.skip(Reason.LIMIT);
        }
        if (policy.levels().contains(level)) {
            return Decision.asking();
        }
        if (level == AnswerLevel.L4 && policy.l4ProbeRate() > 0) {
            return random.nextDouble() < policy.l4ProbeRate() ? Decision.asking() : Decision.skip(Reason.PROBE_MISS);
        }
        return Decision.skip(Reason.LEVEL_NOT_TARGET);
    }
}
