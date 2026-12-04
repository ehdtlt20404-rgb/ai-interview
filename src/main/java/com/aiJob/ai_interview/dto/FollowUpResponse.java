package com.aiJob.ai_interview.dto;

/**
 * needFollow=false면 id/question/intent는 null.
 */
public record FollowUpResponse(boolean needFollow, String id, String question, String intent) {

    public static FollowUpResponse none() {
        return new FollowUpResponse(false, null, null, null);
    }
}
