package com.aiJob.ai_interview.config;

import java.util.random.RandomGenerator;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RandomConfig {

    /** 꼬리질문 L4 probe용 난수. 테스트에서는 고정 값 구현으로 바꿔 끼운다 */
    @Bean
    public RandomGenerator followUpRandom() {
        return RandomGenerator.getDefault();
    }
}
