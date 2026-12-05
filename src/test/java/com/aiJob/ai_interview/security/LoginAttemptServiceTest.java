package com.aiJob.ai_interview.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;

class LoginAttemptServiceTest {

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-05T10:00:00Z"));
    private final LoginAttemptService service = new LoginAttemptService(clock);

    @Test
    void blocksOnFifthFailureForFiveMinutes() {
        for (int i = 1; i < LoginAttemptService.MAX_FAILURES; i++) {
            LoginAttemptService.Failure f = service.recordFailure("1.1.1.1");
            assertThat(f.count()).isEqualTo(i);
            assertThat(f.blocked()).isFalse();
        }
        LoginAttemptService.Failure fifth = service.recordFailure("1.1.1.1");
        assertThat(fifth.blocked()).isTrue();
        assertThat(fifth.blockedUntil()).isEqualTo(clock.instant().plus(Duration.ofMinutes(5)));
        assertThat(service.blockedUntil("1.1.1.1")).contains(fifth.blockedUntil());
        // 다른 IP는 영향 없음
        assertThat(service.blockedUntil("2.2.2.2")).isEmpty();
    }

    @Test
    void unblocksAfterFiveMinutes() {
        for (int i = 0; i < LoginAttemptService.MAX_FAILURES; i++) {
            service.recordFailure("1.1.1.1");
        }
        clock.advance(Duration.ofMinutes(5).minusSeconds(1));
        assertThat(service.blockedUntil("1.1.1.1")).isPresent();
        clock.advance(Duration.ofSeconds(1));
        assertThat(service.blockedUntil("1.1.1.1")).isEmpty();
        // 풀린 뒤에는 실패 수가 처음부터 다시 센다
        assertThat(service.recordFailure("1.1.1.1").count()).isEqualTo(1);
    }

    @Test
    void successResetsAndOldFailuresExpire() {
        service.recordFailure("1.1.1.1");
        service.recordFailure("1.1.1.1");
        service.recordSuccess("1.1.1.1");
        assertThat(service.recordFailure("1.1.1.1").count()).isEqualTo(1);
        // 마지막 실패 후 5분이 지나면 잊는다
        clock.advance(Duration.ofMinutes(6));
        assertThat(service.recordFailure("1.1.1.1").count()).isEqualTo(1);
    }
}
