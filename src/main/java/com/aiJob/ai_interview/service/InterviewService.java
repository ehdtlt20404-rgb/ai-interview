package com.aiJob.ai_interview.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.aiJob.ai_interview.config.InterviewProperties;
import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.dto.AnswerRequest;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.FollowUpResponse;
import com.aiJob.ai_interview.dto.LlmFollowUpResult;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.ItemEvaluation;
import com.aiJob.ai_interview.dto.LlmFinishResult;
import com.aiJob.ai_interview.dto.LlmQuestion;
import com.aiJob.ai_interview.dto.LlmStartResult;
import com.aiJob.ai_interview.dto.QaItem;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.StartResponse;
import com.aiJob.ai_interview.llm.FinishPrompt;
import com.aiJob.ai_interview.llm.FollowUpPrompt;
import com.aiJob.ai_interview.llm.LlmJsonCaller;
import com.aiJob.ai_interview.llm.PromptFactory;
import com.aiJob.ai_interview.llm.StartPrompt;

@Service
public class InterviewService {

    private static final Logger log = LoggerFactory.getLogger(InterviewService.class);

    static final Set<String> ALLOWED_CATEGORIES = Set.of("기술", "인성", "경험", "상황");
    static final String ETC_CATEGORY = "기타";

    static final int MIN_SCORE = 0;
    static final int MAX_SCORE = 10;
    static final int MIN_TOTAL = 0;
    static final int MAX_TOTAL = 100;

    private final LlmJsonCaller llmJsonCaller;
    private final PromptFactory promptFactory;
    private final LlmProperties llmProperties;
    private final InterviewProperties interviewProperties;

    public InterviewService(LlmJsonCaller llmJsonCaller, PromptFactory promptFactory,
                            LlmProperties llmProperties, InterviewProperties interviewProperties) {
        this.llmJsonCaller = llmJsonCaller;
        this.promptFactory = promptFactory;
        this.llmProperties = llmProperties;
        this.interviewProperties = interviewProperties;
    }

    // ===== start =====

    public StartResponse start(InterviewContext ctx) {
        StartPrompt prompt = promptFactory.startPrompt(ctx);
        LlmStartResult result = llmJsonCaller.callForJson(
                "start", llmProperties.quickModel(),
                llmProperties.maxTokens().start(), llmProperties.maxTokensCap().start(), prompt.system(), prompt.user(),
                LlmStartResult.class, startValidator(ctx.count()));

        List<Question> questions = new ArrayList<>(ctx.count());
        for (int i = 0; i < ctx.count(); i++) {
            LlmQuestion q = result.questions().get(i);
            questions.add(new Question(
                    "q" + (i + 1),
                    normalizeCategory(q.category()),
                    q.question().strip(),
                    q.intent() == null ? "" : q.intent().strip()));
        }
        return new StartResponse(questions);
    }

    /** 질문이 요청 수보다 적거나 빈 질문이 있으면 재시도 대상. */
    static LlmJsonCaller.Validator<LlmStartResult> startValidator(int count) {
        return result -> {
            List<LlmQuestion> qs = result.questions();
            if (qs == null || qs.size() < count) {
                return "questions 개수 부족 (요청 " + count + ", 응답 " + (qs == null ? 0 : qs.size()) + ")";
            }
            for (int i = 0; i < count; i++) {
                LlmQuestion q = qs.get(i);
                if (q == null || q.question() == null || q.question().isBlank()) {
                    return "빈 질문 (index " + i + ")";
                }
            }
            return null;
        };
    }

    static String normalizeCategory(String category) {
        if (category == null) {
            return ETC_CATEGORY;
        }
        String c = category.strip();
        return ALLOWED_CATEGORIES.contains(c) ? c : ETC_CATEGORY;
    }

    // ===== answer (꼬리질문 판단) =====

    static final int MIN_ANSWER_LENGTH_FOR_FOLLOW = 10;
    static final List<String> EVASIVE_PHRASES = List.of("모르겠습니다", "모릅니다", "잘 모르겠");
    static final String FOLLOW_ID_SUFFIX = "-f";

    enum SkipReason { IS_FOLLOW, LIMIT, TOO_SHORT, EVASIVE }

    public FollowUpResponse answer(AnswerRequest req) {
        SkipReason skip = skipReason(req);
        if (skip != null) {
            // LLM 호출 없이 서버에서 거른다 (비용 절감)
            log.info("[FOLLOW] skip reason={} qid={}", skip, sanitizeForLog(req.questionId()));
            return FollowUpResponse.none();
        }

        FollowUpPrompt prompt = promptFactory.followUpPrompt(req.context(), req.question(), req.answer());
        LlmFollowUpResult result = llmJsonCaller.callForJson(
                "answer", llmProperties.quickModel(),
                llmProperties.maxTokens().answer(), llmProperties.maxTokensCap().answer(), prompt.system(), prompt.user(),
                LlmFollowUpResult.class, followUpValidator());

        if (!Boolean.TRUE.equals(result.needFollow())) {
            return FollowUpResponse.none();
        }
        return new FollowUpResponse(
                true,
                req.questionId() + FOLLOW_ID_SUFFIX,
                result.question().strip(),
                result.intent() == null ? "" : result.intent().strip());
    }

    /** 꼬리질문이 의미 없는 경우를 LLM 호출 전에 판별. null이면 LLM 판단으로 넘긴다. */
    static SkipReason skipReason(AnswerRequest req) {
        if (req.follow()) {
            return SkipReason.IS_FOLLOW;
        }
        if (req.followUsed() >= followLimit(req.context().count())) {
            return SkipReason.LIMIT;
        }
        String answer = req.answer().strip();
        if (answer.length() < MIN_ANSWER_LENGTH_FOR_FOLLOW) {
            return SkipReason.TOO_SHORT;
        }
        if (EVASIVE_PHRASES.stream().anyMatch(answer::contains)) {
            return SkipReason.EVASIVE;
        }
        return null;
    }

    /** 꼬리질문 상한 = ceil(count / 2) */
    static int followLimit(int count) {
        return (count + 1) / 2;
    }

    /** needFollow 누락, 또는 needFollow=true인데 질문이 비어 있으면 재시도 대상. */
    static LlmJsonCaller.Validator<LlmFollowUpResult> followUpValidator() {
        return result -> {
            if (result.needFollow() == null) {
                return "needFollow 없음";
            }
            if (result.needFollow() && (result.question() == null || result.question().isBlank())) {
                return "needFollow=true인데 question이 비어 있음";
            }
            return null;
        };
    }

    /** 로그 위조 방지: 클라이언트 입력값의 개행 제거 + 길이 제한 */
    private static String sanitizeForLog(String value) {
        String s = value.replaceAll("[\\r\\n\\t]", "_");
        return s.length() > 50 ? s.substring(0, 50) + "..." : s;
    }

    // ===== finish =====

    public FinishResponse finish(InterviewContext ctx, List<QaItem> qaList) {
        FinishPrompt prompt = promptFactory.finishPrompt(ctx, qaList);
        LlmFinishResult result = llmJsonCaller.callForJson(
                "finish", llmProperties.evalModel(),
                llmProperties.maxTokens().finish(), llmProperties.maxTokensCap().finish(), prompt.system(), prompt.user(),
                LlmFinishResult.class, finishValidator(qaList.size()));

        // LLM 값을 그대로 믿지 않는다: 범위 clamp, pass는 서버에서 total로 재계산 (result.pass() 무시)
        int total = clamp(result.total(), MIN_TOTAL, MAX_TOTAL);
        List<ItemEvaluation> items = result.items().stream()
                .map(it -> new ItemEvaluation(
                        clamp(it.score(), MIN_SCORE, MAX_SCORE),
                        nullToEmpty(it.feedback()),
                        nullToEmpty(it.better())))
                .toList();

        return new FinishResponse(
                total,
                total >= interviewProperties.passScore(),
                nullToEmpty(result.summary()),
                nullToEmpty(result.strengths()),
                nullToEmpty(result.weaknesses()),
                items);
    }

    /** items 개수가 문항 수와 다르거나 total이 없으면 재시도 대상. */
    static LlmJsonCaller.Validator<LlmFinishResult> finishValidator(int qaCount) {
        return result -> {
            if (result.total() == null) {
                return "total 없음";
            }
            List<ItemEvaluation> items = result.items();
            if (items == null || items.size() != qaCount) {
                return "items 개수 불일치 (문항 " + qaCount + ", 응답 " + (items == null ? 0 : items.size()) + ")";
            }
            if (items.contains(null)) {
                return "null item 포함";
            }
            return null;
        };
    }

    static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }

    private static String nullToEmpty(String s) {
        return s == null ? "" : s;
    }

    private static List<String> nullToEmpty(List<String> list) {
        return list == null ? List.of() : list;
    }
}
