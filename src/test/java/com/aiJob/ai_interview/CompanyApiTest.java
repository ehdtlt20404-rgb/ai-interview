package com.aiJob.ai_interview;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** 회사 카탈로그 API (LLM 호출 없음) */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CompanyApiTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void listReturnsAllCompaniesWithCardFields() throws Exception {
        mockMvc.perform(get("/api/companies"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(26))
                .andExpect(jsonPath("$[0].id").value("web-backend-sme"))
                .andExpect(jsonPath("$[0].domainLabel").value("웹 백엔드"))
                .andExpect(jsonPath("$[0].tierLabel").value("중소기업"))
                .andExpect(jsonPath("$[0].requiredSkills.length()").value(4))
                .andExpect(jsonPath("$[0].requirements").isArray())
                .andExpect(jsonPath("$[0].preferred").isArray())
                .andExpect(jsonPath("$[0].description").isNotEmpty());
    }

    @Test
    void listFiltersByDomainAndTier() throws Exception {
        mockMvc.perform(get("/api/companies?domain=EMBEDDED"))
                .andExpect(jsonPath("$.length()").value(3));
        mockMvc.perform(get("/api/companies?domain=DATA_AI&tier=LARGE"))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("누리AI"));
        mockMvc.perform(get("/api/companies?domain=COBOL"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void getCompanyReturns404WhenMissing() throws Exception {
        mockMvc.perform(get("/api/companies/embedded-sme"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("칩앤보드"))
                .andExpect(jsonPath("$.domain").value("EMBEDDED"));
        mockMvc.perform(get("/api/companies/no-such-company"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("COMPANY_NOT_FOUND"));
    }
}
