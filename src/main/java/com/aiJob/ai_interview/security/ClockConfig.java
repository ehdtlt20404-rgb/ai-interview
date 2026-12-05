package com.aiJob.ai_interview.security;

import java.time.Clock;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class ClockConfig {

    /** 로그인 차단 시간 계산용. 테스트에서는 고정·이동 가능한 Clock으로 바꾼다 */
    @Bean
    public Clock clock() {
        return Clock.systemDefaultZone();
    }
}
