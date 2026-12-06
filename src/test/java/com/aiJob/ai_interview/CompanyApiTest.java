package com.aiJob.ai_interview;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;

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
                .andExpect(jsonPath("$.length()").value(382))
                .andExpect(jsonPath("$[0].id").value("pangyo-web-backend-startup-1"))
                .andExpect(jsonPath("$[0].regionId").value("pangyo"))
                .andExpect(jsonPath("$[0].domainLabel").value("웹 백엔드"))
                .andExpect(jsonPath("$[0].tierLabel").value("스타트업"))
                .andExpect(jsonPath("$[0].requiredSkills.length()").value(4))
                .andExpect(jsonPath("$[0].requirements").isArray())
                .andExpect(jsonPath("$[0].preferred").isArray())
                .andExpect(jsonPath("$[0].description").isNotEmpty());
    }

    @Test
    void listFiltersByDomainAndTier() throws Exception {
        mockMvc.perform(get("/api/companies?domain=EMBEDDED"))
                .andExpect(jsonPath("$.length()").value(51));
        mockMvc.perform(get("/api/companies?region=pangyo&domain=DATA_AI&tier=LARGE"))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("누리AI"));
        mockMvc.perform(get("/api/companies?domain=COBOL"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void companiesFilterByRegion() throws Exception {
        mockMvc.perform(get("/api/companies?region=giheung"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(53))
                .andExpect(jsonPath("$[*].regionId", everyItem(is("giheung"))));
        mockMvc.perform(get("/api/companies?region=giheung&domain=EMBEDDED"))
                .andExpect(jsonPath("$.length()").value(23));
        mockMvc.perform(get("/api/companies?region=gangnam&tier=STARTUP"))
                .andExpect(jsonPath("$.length()").value(19));
        mockMvc.perform(get("/api/companies?domain=SECURITY"))
                .andExpect(jsonPath("$.length()").value(17))
                .andExpect(jsonPath("$[0].domainLabel").value("보안"));
        mockMvc.perform(get("/api/companies?region=atlantis"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void regionsEndpointReturnsCountsByTierAndDomain() throws Exception {
        mockMvc.perform(get("/api/regions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(7))
                .andExpect(jsonPath("$[0].id").value("pangyo"))
                .andExpect(jsonPath("$[0].name").value("판교"))
                .andExpect(jsonPath("$[0].companyCount").value(55))
                .andExpect(jsonPath("$[0].specialty[0]").value("GAME"))
                .andExpect(jsonPath("$[0].specialtyLabels[0]").value("게임"))
                .andExpect(jsonPath("$[0].pin.x").isNumber())
                .andExpect(jsonPath("$[0].center.lon").value(127.111))
                .andExpect(jsonPath("$[0].center.lat").value(37.401))
                .andExpect(jsonPath("$[0].mapSeed").isNumber())
                // 규모 5개 (0 포함, 작은 회사부터), 합 = 회사 수
                .andExpect(jsonPath("$[0].tierCounts.length()").value(5))
                .andExpect(jsonPath("$[0].tierCounts[0].tier").value("STARTUP"))
                .andExpect(jsonPath("$[0].tierCounts[0].count").value(12))
                .andExpect(jsonPath("$[0].tierCounts[1].count").value(19))
                .andExpect(jsonPath("$[0].tierCounts[4].tier").value("LARGE"))
                .andExpect(jsonPath("$[0].tierCounts[4].count").value(8))
                // 분야는 많은 순
                .andExpect(jsonPath("$[0].domainCounts[0].domain").value("GAME"))
                .andExpect(jsonPath("$[0].domainCounts[0].label").value("게임"))
                .andExpect(jsonPath("$[0].domainCounts[0].count").value(14))
                .andExpect(jsonPath("$[4].id").value("giheung"))
                .andExpect(jsonPath("$[4].domainCounts[0].domain").value("EMBEDDED"))
                .andExpect(jsonPath("$[4].domainCounts[0].count").value(23));
    }

    @Test
    void getCompanyReturns404WhenMissing() throws Exception {
        mockMvc.perform(get("/api/companies/embedded-sme"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("칩앤보드"))
                .andExpect(jsonPath("$.domain").value("EMBEDDED"))
                .andExpect(jsonPath("$.regionId").value("guro"));
        mockMvc.perform(get("/api/companies/no-such-company"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("COMPANY_NOT_FOUND"));
    }
}
