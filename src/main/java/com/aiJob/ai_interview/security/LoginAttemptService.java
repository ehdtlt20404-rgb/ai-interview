package com.aiJob.ai_interview.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

/**
 * 관리자 로그인 실패 제한: IP당 MAX_FAILURES회 실패하면 BLOCK 동안 차단 (메모리 카운터, 재시작하면 초기화).
 * 실패 기록은 마지막 실패 후 BLOCK이 지나면 잊는다. 시간은 Clock으로 받아 테스트에서 바꿔 끼운다
 */
@Service
public class LoginAttemptService {

    public static final int MAX_FAILURES = 5;
    public static final Duration BLOCK = Duration.ofMinutes(5);
    /** 이 수를 넘으면 기록할 때 만료된 항목을 정리한다 (메모리 상한) */
    static final int CLEANUP_THRESHOLD = 10_000;

    /** 실패 결과: 지금까지 실패 수, 차단됐으면 풀리는 시각 */
    public record Failure(int count, Instant blockedUntil) {
        public boolean blocked() {
            return blockedUntil != null;
        }
    }

    private record Entry(int failures, Instant lastFailure, Instant blockedUntil) {
        boolean expired(Instant now) {
            return blockedUntil != null ? !now.isBefore(blockedUntil) : !now.isBefore(lastFailure.plus(BLOCK));
        }
    }

    private final ConcurrentHashMap<String, Entry> entries = new ConcurrentHashMap<>();
    private final Clock clock;

    public LoginAttemptService(Clock clock) {
        this.clock = clock;
    }

    /** 차단 중이면 풀리는 시각 */
    public Optional<Instant> blockedUntil(String ip) {
        Instant now = clock.instant();
        Entry e = entries.get(ip);
        if (e == null || e.blockedUntil() == null) {
            return Optional.empty();
        }
        if (e.expired(now)) {
            entries.remove(ip, e);
            return Optional.empty();
        }
        return Optional.of(e.blockedUntil());
    }

    public Failure recordFailure(String ip) {
        Instant now = clock.instant();
        if (entries.size() > CLEANUP_THRESHOLD) {
            entries.entrySet().removeIf(x -> x.getValue().expired(now));
        }
        Entry e = entries.compute(ip, (k, old) -> {
            int failures = (old == null || old.expired(now) ? 0 : old.failures()) + 1;
            return new Entry(failures, now, failures >= MAX_FAILURES ? now.plus(BLOCK) : null);
        });
        return new Failure(e.failures(), e.blockedUntil());
    }

    public void recordSuccess(String ip) {
        entries.remove(ip);
    }
}
