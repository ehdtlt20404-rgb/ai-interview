package com.aiJob.ai_interview.service;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.aiJob.ai_interview.catalog.Company;
import com.aiJob.ai_interview.catalog.CompanyCatalog;
import com.aiJob.ai_interview.config.InterviewProperties;
import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.domain.AnswerLevel;
import com.aiJob.ai_interview.domain.Interview;
import com.aiJob.ai_interview.domain.InterviewQuestion;
import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.domain.QuestionEvaluation;
import com.aiJob.ai_interview.dto.CreateInterviewResponse;
import com.aiJob.ai_interview.dto.FinishResponse;
import com.aiJob.ai_interview.dto.FollowUp;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.ItemEvaluation;
import com.aiJob.ai_interview.dto.LlmFinishResult;
import com.aiJob.ai_interview.dto.LlmAnswerAssessment;
import com.aiJob.ai_interview.dto.LlmQuestion;
import com.aiJob.ai_interview.dto.LlmStartResult;
import com.aiJob.ai_interview.dto.QaItem;
import com.aiJob.ai_interview.dto.ReEvaluationResponse;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.SubmitAnswerRequest;
import com.aiJob.ai_interview.dto.SubmitAnswerResponse;
import com.aiJob.ai_interview.exception.InterviewAlreadyFinishedException;
import com.aiJob.ai_interview.exception.InterviewNotFinishedException;
import com.aiJob.ai_interview.exception.InterviewNotFoundException;
import com.aiJob.ai_interview.exception.LlmException;
import com.aiJob.ai_interview.llm.FinishPrompt;
import com.aiJob.ai_interview.llm.FollowUpPrompt;
import com.aiJob.ai_interview.llm.LlmCallContext;
import com.aiJob.ai_interview.llm.LlmJsonCaller;
import com.aiJob.ai_interview.llm.PromptFactory;
import com.aiJob.ai_interview.llm.StartPrompt;
import com.aiJob.ai_interview.repository.InterviewRepository;

/**
 * DB 기반 면접 진행. 평가는 DB에 저장된 질문/답변만 사용한다.
 * <p>
 * LLM 호출 동안에는 DB 트랜잭션을 잡지 않는다: 트랜잭션은 TransactionTemplate으로 LLM 호출 앞뒤에만 짧게 연다.
 */
@Service
public class InterviewService {

    private static final Logger log = LoggerFactory.getLogger(InterviewService.class);

    static final String AI_CATEGORY = "AI활용";
    static final Set<String> ALLOWED_CATEGORIES = Set.of("기술", "인성", "경험", "상황", AI_CATEGORY);
    static final String ETC_CATEGORY = "기타";

    static final int MIN_SCORE = 0;
    static final int MAX_SCORE = 10;
    static final int MIN_TOTAL = 0;
    static final int MAX_TOTAL = 100;

    /** DB 컬럼 길이 (interview_question.question / intent) */
    static final int QUESTION_MAX_LENGTH = 500;
    static final int INTENT_MAX_LENGTH = 200;

    private final LlmJsonCaller llmJsonCaller;
    private final PromptFactory promptFactory;
    private final LlmProperties llmProperties;
    private final InterviewProperties interviewProperties;
    private final InterviewRepository interviewRepository;
    private final TransactionTemplate tx;
    private final FollowUpPolicy followUpPolicy;
    private final CompanyCatalog companyCatalog;

    public InterviewService(LlmJsonCaller llmJsonCaller, PromptFactory promptFactory,
                            LlmProperties llmProperties, InterviewProperties interviewProperties,
                            InterviewRepository interviewRepository, TransactionTemplate transactionTemplate,
                            FollowUpPolicy followUpPolicy, CompanyCatalog companyCatalog) {
        this.llmJsonCaller = llmJsonCaller;
        this.promptFactory = promptFactory;
        this.llmProperties = llmProperties;
        this.interviewProperties = interviewProperties;
        this.interviewRepository = interviewRepository;
        this.tx = transactionTemplate;
        this.followUpPolicy = followUpPolicy;
        this.companyCatalog = companyCatalog;
    }

    // ===== start =====

    /**
     * companyId가 있으면 카탈로그 회사의 tier·회사명으로 덮어쓰고(요청 값 무시) 채용공고를 프롬프트에 넣는다.
     * 없으면 요청 값 그대로 (빠른 모드).
     */
    public CreateInterviewResponse start(InterviewContext request) {
        Company posting = request.companyId() == null ? null : companyCatalog.get(request.companyId());
        InterviewContext ctx = posting == null
                ? request
                : request.withCompany(posting.id(), posting.tier(), posting.name());
        log.info("[INTERVIEW] start companyId={} tier={} domain={}", ctx.companyId(), ctx.companyTier(),
                posting == null ? null : posting.domain());
        Interview interview = Interview.create(ctx);

        // 트랜잭션 밖에서 LLM 호출 → 성공한 경우에만 저장
        StartPrompt prompt = promptFactory.startPrompt(ctx, posting);
        LlmStartResult result = LlmCallContext.withInterview(interview.getId(), () -> llmJsonCaller.callForJson(
                "start", llmProperties.quickModel(),
                llmProperties.maxTokens().start(), llmProperties.maxTokensCap().start(), prompt.system(), prompt.user(),
                LlmStartResult.class, startValidator(ctx.count(), ctx.aiQuestionEnabled())));

        List<Question> questions = toQuestions(result, ctx.count());
        for (Question q : questions) {
            interview.addQuestion(q.id(), q.category(), q.question(), q.intent());
        }
        tx.executeWithoutResult(status -> interviewRepository.save(interview));
        return new CreateInterviewResponse(interview.getId(), questions);
    }

    /** LLM 질문 → 서버 id q1..qN, count개 절삭, 허용 외 category는 기타, DB 길이에 맞춰 자름. */
    static List<Question> toQuestions(LlmStartResult result, int count) {
        List<Question> questions = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            LlmQuestion q = result.questions().get(i);
            questions.add(new Question(
                    "q" + (i + 1),
                    normalizeCategory(q.category()),
                    truncate(q.question().strip(), QUESTION_MAX_LENGTH),
                    q.intent() == null ? "" : truncate(q.intent().strip(), INTENT_MAX_LENGTH)));
        }
        return questions;
    }

    /**
     * 재시도 대상: 질문이 요청 수보다 적음, 빈 질문, 또는 (앞 count개 중) AI활용 질문 수가
     * includeAiQuestion=true면 정확히 1개, false면 0개가 아님.
     */
    static LlmJsonCaller.Validator<LlmStartResult> startValidator(int count, boolean includeAiQuestion) {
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
            long aiCount = qs.subList(0, count).stream()
                    .filter(q -> q.category() != null && AI_CATEGORY.equals(q.category().strip()))
                    .count();
            int expected = includeAiQuestion ? 1 : 0;
            if (aiCount != expected) {
                return "AI활용 질문 수 불일치 (기대 " + expected + ", 응답 " + aiCount + ")";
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

    // ===== answer (저장 + 답변 수준 분류 + 꼬리질문 정책) =====

    static final int MIN_ANSWER_LENGTH_FOR_FOLLOW = 10;
    /** 회피 문구가 있어도 이 길이 이상이면 성실한 답변으로 보고 LLM 분류로 넘긴다 */
    static final int EVASIVE_MAX_LENGTH = 30;
    static final List<String> EVASIVE_PHRASES = List.of("모르겠습니다", "모릅니다", "잘 모르겠");
    static final String FOLLOW_ID_SUFFIX = "-f";

    /**
     * LLM 호출 전 서버 필터. 꼬리질문 상한(LIMIT)은 tier 정책 판단(FollowUpPolicy)에서 본다.
     * 코드는 로그에만 쓰고, answer_gap에는 사용자 문구(userMessage)를 저장한다.
     */
    enum SkipReason {
        IS_FOLLOW("꼬리질문 답변은 원래 질문과 함께 평가합니다"),
        TOO_SHORT("답변이 너무 짧아 평가할 내용이 없습니다"),
        EVASIVE("구체적인 답변 없이 모른다고 답해 평가할 내용이 없습니다");

        private final String userMessage;

        SkipReason(String userMessage) {
            this.userMessage = userMessage;
        }

        String userMessage() {
            return userMessage;
        }
    }

    /** 1단계 트랜잭션에서 꺼낸, LLM 분류에 필요한 값 */
    private record AnsweredQuestion(InterviewContext ctx, String qid, String category, String question,
                                    String answer, SkipReason skip) {
    }

    /**
     * 결정 순서: ① 서버 필터(IS_FOLLOW, TOO_SHORT, EVASIVE) → ② LLM 답변 수준 분류 → ③ tier 정책 판단.
     * 짧은·회피 답변은 LLM 없이 L0으로 기록하고, 꼬리질문 답변은 분류하지 않는다.
     */
    public SubmitAnswerResponse answer(String interviewId, SubmitAnswerRequest req) {
        // 1) 트랜잭션: 답변 저장 + 서버 필터
        AnsweredQuestion answered = tx.execute(status -> {
            Interview interview = interviewRepository.findForUpdateById(interviewId)
                    .orElseThrow(InterviewService::notFound);
            InterviewQuestion q = interview.answer(req.questionId(), req.answer());
            SkipReason skip = skipReason(q.isFollow(), req.answer());
            if (skip == SkipReason.TOO_SHORT || skip == SkipReason.EVASIVE) {
                interview.assessAnswer(q.getQid(), AnswerLevel.L0, skip.userMessage());
            }
            return new AnsweredQuestion(interview.toContext(), q.getQid(), q.getCategory(), q.getQuestion(),
                    req.answer(), skip);
        });

        if (answered.skip() != null) {
            log.info("[FOLLOW] skip reason={} qid={}", answered.skip(), answered.qid());
            return SubmitAnswerResponse.saved(null);
        }

        // 2) 트랜잭션 밖: LLM 답변 수준 분류. 실패해도 답변은 이미 저장됐으므로 꼬리질문 없이 진행
        LlmAnswerAssessment assessment;
        try {
            FollowUpPrompt prompt = promptFactory.followUpPrompt(answered.ctx(), answered.category(),
                    answered.question(), answered.answer());
            assessment = LlmCallContext.withInterview(interviewId, () -> llmJsonCaller.callForJson(
                    "answer", llmProperties.quickModel(),
                    llmProperties.maxTokens().answer(), llmProperties.maxTokensCap().answer(),
                    prompt.system(), prompt.user(), LlmAnswerAssessment.class, assessmentValidator()));
        } catch (LlmException e) {
            log.warn("[FOLLOW] skip reason=LLM_ERROR qid={} code={}", answered.qid(), e.getType());
            return SubmitAnswerResponse.saved(null);
        }
        AnswerLevel level = AnswerLevel.parse(assessment.level());
        String gap = assessment.gap() == null ? "" : assessment.gap().strip();

        // 3) 트랜잭션: 수준 저장 + 정책 판단 + (ASK면) 부모 바로 뒤에 꼬리질문 저장
        String followId = answered.qid() + FOLLOW_ID_SUFFIX;
        FollowUp followUp = tx.execute(status -> {
            Interview interview = interviewRepository.findForUpdateById(interviewId)
                    .orElseThrow(InterviewService::notFound);
            interview.assessAnswer(answered.qid(), level, gap);
            FollowUpPolicy.Decision decision = followUpPolicy.decide(
                    interview.getCompanyTier(), level, interview.followUpCount(), interview.getQuestionCount());
            log.info("[FOLLOW] qid={} tier={} level={} decision={} reason={}", answered.qid(),
                    interview.getCompanyTier(), level, decision.ask() ? "ASK" : "SKIP", decision.reason());
            if (!decision.ask()) {
                return null;
            }
            if (interview.getStatus() != InterviewStatus.IN_PROGRESS || interview.hasQuestion(followId)) {
                log.info("[FOLLOW] skip reason=STATE_CHANGED qid={}", answered.qid());
                return null;
            }
            String question = truncate(assessment.followUpCandidate().strip(), QUESTION_MAX_LENGTH);
            String intent = assessment.intent() == null ? "" : truncate(assessment.intent().strip(), INTENT_MAX_LENGTH);
            interview.insertFollowUpAfter(answered.qid(), followId, answered.category(), question, intent);
            return new FollowUp(followId, question, intent);
        });
        return SubmitAnswerResponse.saved(followUp);
    }

    /** 꼬리질문·분류가 의미 없는 경우를 LLM 호출 전에 판별. null이면 LLM 분류로 넘긴다. */
    static SkipReason skipReason(boolean isFollow, String answer) {
        if (isFollow) {
            return SkipReason.IS_FOLLOW;
        }
        String a = answer.strip();
        if (a.length() < MIN_ANSWER_LENGTH_FOR_FOLLOW) {
            return SkipReason.TOO_SHORT;
        }
        if (a.length() < EVASIVE_MAX_LENGTH && EVASIVE_PHRASES.stream().anyMatch(a::contains)) {
            return SkipReason.EVASIVE;
        }
        return null;
    }

    /** 재시도 대상: level이 L0~L4가 아님, 또는 L1~L4인데 followUpCandidate가 비어 있음. */
    static LlmJsonCaller.Validator<LlmAnswerAssessment> assessmentValidator() {
        return result -> {
            AnswerLevel level = AnswerLevel.parse(result.level());
            if (level == null) {
                return "level 값이 올바르지 않음: " + result.level();
            }
            if (level != AnswerLevel.L0
                    && (result.followUpCandidate() == null || result.followUpCandidate().isBlank())) {
                return level + "인데 followUpCandidate가 비어 있음";
            }
            return null;
        };
    }

    // ===== finish =====

    /**
     * 평가 시작 트랜잭션에서 꺼낸 값 (qids는 qaList와 같은 seq 순서).
     * startedAt은 이번 평가의 식별자: 결과 저장 시 DB 값과 다르면 다른 요청이 평가를 이어받은 것이다.
     */
    private record EvaluationInput(InterviewContext ctx, List<QaItem> qaList, List<String> qids,
                                   LocalDateTime startedAt) {
    }

    public FinishResponse finish(String interviewId) {
        // A) 트랜잭션: IN_PROGRESS/FAILED/stale EVALUATING → EVALUATING (시작 시각 기록).
        //    커밋 시 version 충돌이면 OptimisticLockingFailureException(409 CONCURRENT_UPDATE)
        EvaluationInput input = tx.execute(status -> {
            Interview interview = interviewRepository.findWithQuestionsById(interviewId)
                    .orElseThrow(InterviewService::notFound);
            LocalDateTime now = now();
            boolean stale = interview.isStaleEvaluating(now, interviewProperties.evaluatingTimeout());
            interview.startEvaluating(now, interviewProperties.evaluatingTimeout());
            if (stale) {
                log.warn("[FINISH] stale EVALUATING taken over id={}", interviewId);
            }
            return evaluationInput(interview, now);
        });

        // 트랜잭션 밖: LLM 평가
        LlmFinishResult result;
        try {
            result = callEvaluation(interviewId, "finish", input);
        } catch (RuntimeException e) {
            markFailed(interviewId, input.startedAt());
            throw e;
        }

        FinishResponse response = toFinishResponse(result);

        // B) 트랜잭션: 결과 저장 (EVALUATING → FINISHED). 저장 실패 시 EVALUATING에 묶이지 않게 FAILED 처리
        try {
            saveResult(interviewId, input, response);
        } catch (RuntimeException e) {
            markFailed(interviewId, input.startedAt());
            throw e;
        }
        return response;
    }

    private static EvaluationInput evaluationInput(Interview interview, LocalDateTime startedAt) {
        List<QaItem> qaList = new ArrayList<>();
        List<String> qids = new ArrayList<>();
        for (InterviewQuestion q : interview.getQuestions()) {
            qaList.add(new QaItem(q.getQuestion(), q.getAnswer(), q.isFollow(), q.getCategory(), q.getAnswerLevel()));
            qids.add(q.getQid());
        }
        return new EvaluationInput(interview.toContext(), qaList, qids, startedAt);
    }

    private LlmFinishResult callEvaluation(String interviewId, String op, EvaluationInput input) {
        FinishPrompt prompt = promptFactory.finishPrompt(input.ctx(), input.qaList());
        return LlmCallContext.withInterview(interviewId, () -> llmJsonCaller.callForJson(
                op, llmProperties.evalModel(),
                llmProperties.maxTokens().finish(), llmProperties.maxTokensCap().finish(),
                prompt.system(), prompt.user(), LlmFinishResult.class, finishValidator(input.qaList().size())));
    }

    private void saveResult(String interviewId, EvaluationInput input, FinishResponse response) {
        tx.executeWithoutResult(status -> {
            Interview interview = interviewRepository.findWithQuestionsById(interviewId)
                    .orElseThrow(InterviewService::notFound);
            if (!isCurrentEvaluation(interview, input.startedAt())) {
                // stale로 판단되어 다른 요청이 평가를 이어받았다 → 늦게 끝난 이 결과는 버린다
                log.warn("[FINISH] superseded evaluation discarded id={}", interviewId);
                throw new InterviewAlreadyFinishedException("다른 요청이 평가를 이어받았습니다");
            }
            List<QuestionEvaluation> evaluations = new ArrayList<>();
            for (int i = 0; i < input.qids().size(); i++) {
                ItemEvaluation item = response.items().get(i);
                evaluations.add(new QuestionEvaluation(input.qids().get(i), item.score(), item.feedback(),
                        item.better()));
            }
            interview.finish(response.total(), response.pass(), response.summary(), response.strengths(),
                    response.weaknesses(), evaluations);
        });
    }

    /** B) 실패 처리: 이번 평가가 아직 유효할 때만 EVALUATING → FAILED. 여기서 실패해도 원래 예외를 가리지 않는다. */
    private void markFailed(String interviewId, LocalDateTime startedAt) {
        try {
            tx.executeWithoutResult(status -> interviewRepository.findWithQuestionsById(interviewId)
                    .filter(interview -> isCurrentEvaluation(interview, startedAt))
                    .ifPresent(Interview::fail));
        } catch (RuntimeException e) {
            log.warn("[FINISH] mark FAILED failed id={} cause={}", interviewId, e.getClass().getSimpleName());
        }
    }

    private static boolean isCurrentEvaluation(Interview interview, LocalDateTime startedAt) {
        return interview.getStatus() == InterviewStatus.EVALUATING
                && startedAt.equals(interview.getEvaluatingStartedAt());
    }

    /** DB TIMESTAMP 왕복 후에도 equals 비교가 되도록 ms 단위로 자른다 */
    private static LocalDateTime now() {
        return LocalDateTime.now().truncatedTo(ChronoUnit.MILLIS);
    }

    // ===== 재평가 (local 프로필 전용 점수 일관성 측정) =====

    static final String REEVALUATE_OP = "reevaluate";

    /**
     * FINISHED 면접의 저장된 질문/답변으로 평가만 times번 다시 돌린다. 면접 데이터는 변경하지 않는다
     * (LLM 호출 기록은 비용 추적을 위해 llm_call_log에 op=reevaluate로 남는다).
     */
    public ReEvaluationResponse reEvaluate(String interviewId, int times) {
        EvaluationInput input = tx.execute(status -> {
            status.setRollbackOnly();
            Interview interview = interviewRepository.findWithQuestionsById(interviewId)
                    .orElseThrow(InterviewService::notFound);
            if (interview.getStatus() != InterviewStatus.FINISHED) {
                throw new InterviewNotFinishedException("평가가 완료된 면접만 재평가할 수 있습니다");
            }
            return evaluationInput(interview, interview.getEvaluatingStartedAt());
        });
        List<Integer> totals = new ArrayList<>(times);
        for (int i = 0; i < times; i++) {
            totals.add(toFinishResponse(callEvaluation(interviewId, REEVALUATE_OP, input)).total());
        }
        return ReEvaluationResponse.of(totals);
    }

    /** LLM 값을 그대로 믿지 않는다: 범위 clamp, pass는 서버에서 total로 재계산 (result.pass() 무시) */
    FinishResponse toFinishResponse(LlmFinishResult result) {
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

    // ===== 공통 =====

    private static InterviewNotFoundException notFound() {
        return new InterviewNotFoundException("면접을 찾을 수 없습니다");
    }

    static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }

    private static String truncate(String s, int max) {
        return s.length() > max ? s.substring(0, max) : s;
    }

    private static String nullToEmpty(String s) {
        return s == null ? "" : s;
    }

    private static List<String> nullToEmpty(List<String> list) {
        return list == null ? List.of() : list;
    }
}
