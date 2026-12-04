package com.aiJob.ai_interview.dto.query;

import java.time.LocalDateTime;
import java.util.List;

import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.dto.Career;
import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.InterviewType;
import com.aiJob.ai_interview.dto.JobFamily;
import com.aiJob.ai_interview.dto.Level;

/**
 * 면접 상세. 평가 전(IN_PROGRESS 등) 문항의 score/feedback/better는 null 그대로, result는 FINISHED일 때만 채운다.
 *
 * @param passScore 합격 기준 총점 (현재 설정값 interview.pass-score. 화면의 "합격 기준점" 표시용)
 */
public record InterviewDetail(
        String id,
        InterviewStatus status,
        LocalDateTime createdAt,
        LocalDateTime finishedAt,
        int passScore,
        Context context,
        List<QuestionDetail> questions,
        Result result
) {

    public record Context(
            String role,
            JobFamily jobFamily,
            CompanyTier companyTier,
            List<String> skills,
            String companyName,
            Career career,
            InterviewType type,
            Level level,
            int count,
            boolean includeAiQuestion,
            String companyId,
            CompanyDomain domain,
            String regionId
    ) {
    }

    /** @param id 질문 id (q1, q2-f ...) */
    public record QuestionDetail(
            String id,
            int seq,
            String category,
            String question,
            String intent,
            boolean follow,
            String parentId,
            String answer,
            LocalDateTime answeredAt,
            AnswerLevel answerLevel,
            String answerGap,
            Integer score,
            String feedback,
            String better
    ) {
    }

    public record Result(
            int total,
            boolean pass,
            String summary,
            List<String> strengths,
            List<String> weaknesses
    ) {
    }
}
