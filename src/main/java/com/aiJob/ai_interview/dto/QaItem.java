package com.aiJob.ai_interview.dto;

/**
 * 평가 프롬프트용 문답 1건 (서버 내부용). DB에 저장된 질문/답변으로만 만든다.
 *
 * @param follow   꼬리질문 여부
 * @param category 질문 카테고리 (없으면 null)
 */
public record QaItem(
        String question,
        String answer,
        boolean follow,
        String category
) {
}
