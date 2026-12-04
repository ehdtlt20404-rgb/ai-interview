package com.aiJob.ai_interview.config;

import java.util.Map;
import java.util.Set;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.dto.CompanyTier;

/**
 * 회사 유형별 꼬리질문 정책 (interview.follow-up.policy). 모든 CompanyTier에 정책이 있어야 기동된다.
 *
 * @param policy tier → 정책
 */
@ConfigurationProperties(prefix = "interview.follow-up")
public record FollowUpProperties(Map<CompanyTier, TierPolicy> policy) {

    /**
     * @param max         면접당 꼬리질문 최대 개수. -1이면 기본 질문 수
     * @param levels      꼬리질문 대상 답변 수준 (L0은 넣어도 무시)
     * @param l4ProbeRate levels에 L4가 없을 때 L4 답변에 꼬리질문할 확률 (0~1, 기본 0)
     */
    public record TierPolicy(int max, Set<AnswerLevel> levels, @DefaultValue("0") double l4ProbeRate) {
        public TierPolicy {
            if (max < -1) {
                throw new IllegalStateException("interview.follow-up.policy.*.max는 -1 이상이어야 합니다: " + max);
            }
            if (l4ProbeRate < 0 || l4ProbeRate > 1) {
                throw new IllegalStateException("interview.follow-up.policy.*.l4-probe-rate는 0~1이어야 합니다: " + l4ProbeRate);
            }
            levels = levels == null ? Set.of() : Set.copyOf(levels);
        }

        /** 실제 상한: max=-1이면 기본 질문 수 */
        public int limit(int baseQuestionCount) {
            return max < 0 ? baseQuestionCount : max;
        }
    }

    public FollowUpProperties {
        if (policy == null) {
            throw new IllegalStateException("interview.follow-up.policy가 설정되지 않았습니다");
        }
        for (CompanyTier tier : CompanyTier.values()) {
            if (!policy.containsKey(tier)) {
                throw new IllegalStateException("interview.follow-up.policy." + tier.name() + " 정책이 없습니다");
            }
        }
        policy = Map.copyOf(policy);
    }

    public TierPolicy of(CompanyTier tier) {
        return policy.get(tier);
    }
}
