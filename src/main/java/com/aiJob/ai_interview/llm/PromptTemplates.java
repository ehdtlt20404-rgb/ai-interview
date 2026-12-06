package com.aiJob.ai_interview.llm;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import com.aiJob.ai_interview.dto.CompanyDomain;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.JobFamily;

/**
 * 직군별 프롬프트 가이드 파일(classpath:prompts/{jobFamily}/...)을 기동 시 1회 읽어 캐시한다.
 * 파일이 없거나 비어 있으면 기동에 실패한다. 새 직군은 JobFamily 값 + 폴더 추가만으로 동작한다.
 */
@Component
public class PromptTemplates {

    static final String BASE_PATH = "prompts/";
    static final String CAREER_FILE = "career.md";
    static final String AI_QUESTIONS_FILE = "ai-questions.md";
    static final String RUBRIC_FILE = "rubric.md";
    static final String ANSWER_LEVEL_FILE = "answer-level.md";

    private final Map<JobFamily, Map<String, String>> cache = new EnumMap<>(JobFamily.class);

    public PromptTemplates() {
        for (JobFamily family : JobFamily.values()) {
            Map<String, String> files = new HashMap<>();
            for (String file : requiredFiles()) {
                files.put(file, load(path(family, file)));
            }
            cache.put(family, files);
        }
    }

    /** 직군 폴더마다 있어야 하는 파일 (폴더 기준 상대 경로) */
    public static List<String> requiredFiles() {
        List<String> files = new ArrayList<>();
        for (CompanyTier tier : CompanyTier.values()) {
            files.add(tierFile(tier));
        }
        for (CompanyDomain domain : CompanyDomain.values()) {
            files.add(domainFile(domain));
        }
        files.add(CAREER_FILE);
        files.add(AI_QUESTIONS_FILE);
        files.add(RUBRIC_FILE);
        files.add(ANSWER_LEVEL_FILE);
        return files;
    }

    public static String path(JobFamily family, String file) {
        return BASE_PATH + family.name() + "/" + file;
    }

    static String tierFile(CompanyTier tier) {
        return "tier/" + tier.name() + ".md";
    }

    static String domainFile(CompanyDomain domain) {
        return "domains/" + domain.name() + ".md";
    }

    /** 회사 분야별 질문 가이드 (6-C) */
    public String domain(JobFamily family, CompanyDomain domain) {
        return get(family, domainFile(domain));
    }

    public String tier(JobFamily family, CompanyTier tier) {
        return get(family, tierFile(tier));
    }

    public String career(JobFamily family) {
        return get(family, CAREER_FILE);
    }

    public String aiQuestions(JobFamily family) {
        return get(family, AI_QUESTIONS_FILE);
    }

    public String rubric(JobFamily family) {
        return get(family, RUBRIC_FILE);
    }

    public String answerLevel(JobFamily family) {
        return get(family, ANSWER_LEVEL_FILE);
    }

    private String get(JobFamily family, String file) {
        return cache.get(family).get(file);
    }

    private static String load(String path) {
        ClassPathResource resource = new ClassPathResource(path);
        if (!resource.exists()) {
            throw new IllegalStateException("프롬프트 파일이 없습니다: classpath:" + path);
        }
        try (InputStream in = resource.getInputStream()) {
            String text = new String(in.readAllBytes(), StandardCharsets.UTF_8).strip();
            if (text.isEmpty()) {
                throw new IllegalStateException("프롬프트 파일이 비어 있습니다: classpath:" + path);
            }
            return text;
        } catch (IOException e) {
            throw new IllegalStateException("프롬프트 파일을 읽지 못했습니다: classpath:" + path, e);
        }
    }
}
