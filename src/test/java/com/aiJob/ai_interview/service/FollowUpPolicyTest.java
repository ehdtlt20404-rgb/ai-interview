package com.aiJob.ai_interview.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.EnumMap;
import java.util.Map;
import java.util.Set;
import java.util.random.RandomGenerator;

import org.junit.jupiter.api.Test;

import com.aiJob.ai_interview.config.FollowUpProperties;
import com.aiJob.ai_interview.config.FollowUpProperties.TierPolicy;
import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.service.FollowUpPolicy.Decision;
import com.aiJob.ai_interview.service.FollowUpPolicy.Reason;

import static com.aiJob.ai_interview.domain.AnswerLevel.L0;
import static com.aiJob.ai_interview.domain.AnswerLevel.L1;
import static com.aiJob.ai_interview.domain.AnswerLevel.L2;
import static com.aiJob.ai_interview.domain.AnswerLevel.L3;
import static com.aiJob.ai_interview.domain.AnswerLevel.L4;

/** application.yml과 같은 정책 표로 꼬리질문 결정을 검증한다 (난수는 고정 값 주입). */
class FollowUpPolicyTest {

    private static FollowUpProperties properties() {
        Map<CompanyTier, TierPolicy> policy = new EnumMap<>(CompanyTier.class);
        policy.put(CompanyTier.SME, new TierPolicy(1, Set.of(L1), 0));
        policy.put(CompanyTier.SI, new TierPolicy(1, Set.of(L1), 0));
        policy.put(CompanyTier.STARTUP, new TierPolicy(2, Set.of(L1, L2), 0));
        policy.put(CompanyTier.MID, new TierPolicy(-1, Set.of(L1, L2, L3), 0));
        policy.put(CompanyTier.LARGE, new TierPolicy(-1, Set.of(L1, L2, L3), 0.5));
        return new FollowUpProperties(policy);
    }

    /** nextDouble()이 항상 value를 돌려주는 고정 난수 */
    private static RandomGenerator fixed(double value) {
        return new RandomGenerator() {
            @Override
            public long nextLong() {
                throw new UnsupportedOperationException();
            }

            @Override
            public double nextDouble() {
                return value;
            }
        };
    }

    private final FollowUpPolicy policy = new FollowUpPolicy(properties(), fixed(0.0));

    @Test
    void policy_sme_askOnlyOnL1() {
        assertThat(policy.decide(CompanyTier.SME, L1, 0, 5)).isEqualTo(new Decision(true, Reason.ASK));
        for (AnswerLevel level : new AnswerLevel[] {L2, L3, L4}) {
            assertThat(policy.decide(CompanyTier.SME, level, 0, 5)).as(level.name())
                    .isEqualTo(new Decision(false, Reason.LEVEL_NOT_TARGET));
        }
        assertThat(policy.decide(CompanyTier.SI, L1, 0, 5).ask()).isTrue();
        assertThat(policy.decide(CompanyTier.SI, L2, 0, 5).ask()).isFalse();
    }

    @Test
    void policy_sme_maxOneFollowUp() {
        assertThat(policy.decide(CompanyTier.SME, L1, 0, 5).ask()).isTrue();
        assertThat(policy.decide(CompanyTier.SME, L1, 1, 5)).isEqualTo(new Decision(false, Reason.LIMIT));
        assertThat(policy.decide(CompanyTier.SI, L1, 1, 10).reason()).isEqualTo(Reason.LIMIT);
        assertThat(policy.decide(CompanyTier.STARTUP, L2, 1, 5).ask()).isTrue();
        assertThat(policy.decide(CompanyTier.STARTUP, L2, 2, 5).reason()).isEqualTo(Reason.LIMIT);
    }

    @Test
    void policy_large_askOnL1ToL3() {
        for (AnswerLevel level : new AnswerLevel[] {L1, L2, L3}) {
            assertThat(policy.decide(CompanyTier.LARGE, level, 3, 5)).as(level.name())
                    .isEqualTo(new Decision(true, Reason.ASK));
            assertThat(policy.decide(CompanyTier.MID, level, 3, 5).ask()).as("MID " + level).isTrue();
        }
    }

    @Test
    void policy_large_l4ProbedByRate() {
        // rate 0.5: 난수 < 0.5면 ASK, 아니면 PROBE_MISS
        assertThat(new FollowUpPolicy(properties(), fixed(0.49)).decide(CompanyTier.LARGE, L4, 0, 5))
                .isEqualTo(new Decision(true, Reason.ASK));
        assertThat(new FollowUpPolicy(properties(), fixed(0.5)).decide(CompanyTier.LARGE, L4, 0, 5))
                .isEqualTo(new Decision(false, Reason.PROBE_MISS));
        // rate 0인 tier는 L4에 난수를 쓰지 않는다
        assertThat(new FollowUpPolicy(properties(), fixed(0.0)).decide(CompanyTier.MID, L4, 0, 5))
                .isEqualTo(new Decision(false, Reason.LEVEL_NOT_TARGET));
        // 상한이 먼저
        assertThat(new FollowUpPolicy(properties(), fixed(0.0)).decide(CompanyTier.LARGE, L4, 5, 5).reason())
                .isEqualTo(Reason.LIMIT);
    }

    @Test
    void policy_l0_neverAsks_anyTier() {
        FollowUpPolicy alwaysProbe = new FollowUpPolicy(properties(), fixed(0.0));
        for (CompanyTier tier : CompanyTier.values()) {
            assertThat(alwaysProbe.decide(tier, L0, 0, 10)).as(tier.name())
                    .isEqualTo(new Decision(false, Reason.LEVEL_NOT_TARGET));
            assertThat(alwaysProbe.decide(tier, null, 0, 10).ask()).as(tier + " 미분류").isFalse();
        }
    }

    @Test
    void policy_midMaxEqualsBaseQuestionCount() {
        assertThat(policy.decide(CompanyTier.MID, L2, 4, 5).ask()).isTrue();
        assertThat(policy.decide(CompanyTier.MID, L2, 5, 5)).isEqualTo(new Decision(false, Reason.LIMIT));
        assertThat(policy.decide(CompanyTier.MID, L2, 6, 7).ask()).isTrue();
        assertThat(policy.decide(CompanyTier.LARGE, L1, 3, 3).reason()).isEqualTo(Reason.LIMIT);
    }

    @Test
    void properties_missingTier_failsOnStartup() {
        Map<CompanyTier, TierPolicy> partial = new EnumMap<>(CompanyTier.class);
        partial.put(CompanyTier.SME, new TierPolicy(1, Set.of(L1), 0));

        assertThatThrownBy(() -> new FollowUpProperties(partial))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("정책이 없습니다");
        assertThatThrownBy(() -> new TierPolicy(-2, Set.of(L1), 0)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new TierPolicy(1, Set.of(L1), 1.5)).isInstanceOf(IllegalStateException.class);
    }
}
