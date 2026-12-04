package com.aiJob.ai_interview.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.aiJob.ai_interview.config.LlmProperties;
import com.aiJob.ai_interview.dto.InterviewContext;
import com.aiJob.ai_interview.dto.LlmQuestion;
import com.aiJob.ai_interview.dto.LlmStartResult;
import com.aiJob.ai_interview.dto.Question;
import com.aiJob.ai_interview.dto.StartResponse;
import com.aiJob.ai_interview.llm.LlmJsonCaller;
import com.aiJob.ai_interview.llm.PromptFactory;
import com.aiJob.ai_interview.llm.StartPrompt;

@Service
public class InterviewService {

    static final Set<String> ALLOWED_CATEGORIES = Set.of("기술", "인성", "경험", "상황");
    static final String ETC_CATEGORY = "기타";

    private final LlmJsonCaller llmJsonCaller;
    private final PromptFactory promptFactory;
    private final LlmProperties properties;

    public InterviewService(LlmJsonCaller llmJsonCaller, PromptFactory promptFactory, LlmProperties properties) {
        this.llmJsonCaller = llmJsonCaller;
        this.promptFactory = promptFactory;
        this.properties = properties;
    }

    public StartResponse start(InterviewContext ctx) {
        StartPrompt prompt = promptFactory.startPrompt(ctx);
        LlmStartResult result = llmJsonCaller.callForJson(
                "start", properties.quickModel(), prompt.system(), prompt.user(),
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
}
