package com.aiJob.ai_interview.repository;

import com.aiJob.ai_interview.domain.LlmCallLog;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LlmCallLogRepository extends JpaRepository<LlmCallLog, Long> {
}
