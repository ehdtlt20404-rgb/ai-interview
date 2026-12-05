package com.aiJob.ai_interview.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** 환경변수 없이 기동 (dummy bootRun과 같은 상태): 앱은 뜨고 관리자 로그인만 항상 실패 */
@SpringBootTest(properties = {"admin.username=", "admin.password-hash="})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class AdminDisabledTest {

    @Autowired
    MockMvc mockMvc;

    @Test
    void adminDisabledWhenCredentialsMissing(CapturedOutput output) throws Exception {
        mockMvc.perform(post("/api/admin/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"admin\",\"password\":\"anything-at-all\"}")
                        .with(r -> {
                            r.setRemoteAddr("10.1.0.1");
                            return r;
                        }))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
        mockMvc.perform(get("/api/admin/me")).andExpect(status().isUnauthorized());
        // 공개 API는 그대로
        mockMvc.perform(get("/api/regions")).andExpect(status().isOk());

        // 기동 시 WARN (빈을 직접 만들어 확인: 컨텍스트가 캐시돼 기동 로그를 못 볼 수 있어서)
        new SecurityConfig().adminUserDetailsService(new AdminProperties("", ""));
        new SecurityConfig().adminUserDetailsService(new AdminProperties("admin", "plain-text-not-bcrypt"));
        assertThat(output).contains("[ADMIN] disabled reason=no-credentials").contains("[ADMIN] disabled reason=invalid-hash");
        assertThat(output).doesNotContain("plain-text-not-bcrypt");
    }
}
