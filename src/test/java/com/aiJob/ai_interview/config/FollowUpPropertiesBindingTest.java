package com.aiJob.ai_interview.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.dto.CompanyTier;

/** application.yml의 정책 표가 명세대로 바인딩되는지 확인 */
@SpringBootTest
@ActiveProfiles("test")
class FollowUpPropertiesBindingTest {

    @Autowired
    private FollowUpProperties properties;

    @Test
    void policy_boundFromApplicationYml() {
        assertThat(properties.of(CompanyTier.SME)).isEqualTo(new FollowUpProperties.TierPolicy(1, Set.of(AnswerLevel.L1), 0));
        assertThat(properties.of(CompanyTier.SI)).isEqualTo(new FollowUpProperties.TierPolicy(1, Set.of(AnswerLevel.L1), 0));
        assertThat(properties.of(CompanyTier.STARTUP))
                .isEqualTo(new FollowUpProperties.TierPolicy(2, Set.of(AnswerLevel.L1, AnswerLevel.L2), 0));
        assertThat(properties.of(CompanyTier.MID)).isEqualTo(new FollowUpProperties.TierPolicy(-1,
                Set.of(AnswerLevel.L1, AnswerLevel.L2, AnswerLevel.L3), 0));
        assertThat(properties.of(CompanyTier.LARGE)).isEqualTo(new FollowUpProperties.TierPolicy(-1,
                Set.of(AnswerLevel.L1, AnswerLevel.L2, AnswerLevel.L3), 0.5));
    }
}
