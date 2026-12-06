package com.aiJob.ai_interview.llm;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.JobFamily;

class PromptTemplatesTest {

    @Test
    void promptFiles_existForEveryJobFamily() throws IOException {
        assertThat(PromptTemplates.requiredFiles())
                .hasSize(CompanyTier.values().length + com.aiJob.ai_interview.dto.CompanyDomain.values().length + 4)
                .contains("tier/STARTUP.md", "tier/SME.md", "tier/SI.md", "tier/MID.md", "tier/LARGE.md",
                        "domains/SECURITY.md", "domains/QA.md", "domains/DATA_ENG.md", "domains/WEB_BACKEND.md",
                        "career.md", "ai-questions.md", "rubric.md", "answer-level.md");
        for (JobFamily family : JobFamily.values()) {
            for (String file : PromptTemplates.requiredFiles()) {
                ClassPathResource resource = new ClassPathResource(PromptTemplates.path(family, file));
                assertThat(resource.exists()).as(resource.getPath()).isTrue();
                try (InputStream in = resource.getInputStream()) {
                    assertThat(new String(in.readAllBytes(), StandardCharsets.UTF_8)).as(resource.getPath()).isNotBlank();
                }
            }
        }
    }

    @Test
    void answerLevelFile_exists() {
        PromptTemplates templates = new PromptTemplates();

        for (JobFamily family : JobFamily.values()) {
            assertThat(new ClassPathResource(PromptTemplates.path(family, "answer-level.md")).exists()).isTrue();
            assertThat(templates.answerLevel(family)).contains("L0", "L1", "L2", "L3", "L4");
        }
    }

    @Test
    void templates_loadAllFilesOnce() {
        PromptTemplates templates = new PromptTemplates();

        for (JobFamily family : JobFamily.values()) {
            for (CompanyTier tier : CompanyTier.values()) {
                assertThat(templates.tier(family, tier)).isNotBlank();
            }
            assertThat(templates.career(family)).isNotBlank();
            assertThat(templates.aiQuestions(family)).isNotBlank();
            assertThat(templates.rubric(family)).contains("2점 이하");
        }
    }
}
