package com.aiJob.ai_interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * @param follow   꼬리질문 여부
 * @param category 질문 카테고리 (start 응답의 category, 없으면 null)
 */
public record QaItem(
        @NotBlank @Size(max = 500) String question,
        @NotBlank @Size(max = 2000) String answer,
        boolean follow,
        String category
) {
}
