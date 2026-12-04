package com.aiJob.ai_interview.dto;

/** @param followUp 꼬리질문이 생성되지 않았으면 null */
public record SubmitAnswerResponse(boolean saved, FollowUp followUp) {

    public static SubmitAnswerResponse saved(FollowUp followUp) {
        return new SubmitAnswerResponse(true, followUp);
    }
}
