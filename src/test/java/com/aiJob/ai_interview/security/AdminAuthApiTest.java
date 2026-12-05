package com.aiJob.ai_interview.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.logging.LogLevel;
import org.springframework.boot.logging.LoggingSystem;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import jakarta.servlet.http.Cookie;

/** 관리자 로그인·인가·CSRF·실패 제한 (계정은 테스트에서 만든 BCrypt 해시) */
@SpringBootTest
// 실패한 요청 본문(비밀번호 포함)을 MockMvc가 출력하지 않게 (로그 검사가 앱 로그만 보도록)
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class AdminAuthApiTest {

    static final String USERNAME = "admin";
    static final String PASSWORD = "S3cret-Admin-Pass!";
    static final String HASH = new BCryptPasswordEncoder(4).encode(PASSWORD);

    @DynamicPropertySource
    static void admin(DynamicPropertyRegistry registry) {
        registry.add("admin.username", () -> USERNAME);
        registry.add("admin.password-hash", () -> HASH);
    }

    @Autowired
    MockMvc mockMvc;

    static String body(String username, String password) {
        return "{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}";
    }

    /** 테스트마다 다른 IP (실패 카운터가 섞이지 않게) */
    static MockHttpServletRequestBuilder login(String ip, String username, String password) {
        return post("/api/admin/login").contentType(MediaType.APPLICATION_JSON).content(body(username, password))
                .with(r -> {
                    r.setRemoteAddr(ip);
                    return r;
                });
    }

    @Test
    void adminEndpointsReturn401WithoutLogin() throws Exception {
        mockMvc.perform(get("/api/admin/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("로그인이 필요합니다"));
        // 리다이렉트·HTML 아님, CSRF가 있어도 로그인 없이는 401
        mockMvc.perform(post("/api/admin/logout").with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist("Location"))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        for (String path : java.util.List.of("/api/admin/interviews", "/api/admin/stats/llm", "/api/admin/stats/interviews")) {
            mockMvc.perform(get(path)).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        }
        // ADMIN이 아닌 로그인은 403
        mockMvc.perform(get("/api/admin/me").with(user("player").roles("USER")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void adminLoginSucceedsWithValidCredentials() throws Exception {
        // 실제 흐름: 로그인 전 /me(401)가 XSRF-TOKEN 쿠키를 내려 주고, 그 값을 X-XSRF-TOKEN 헤더로 보낸다
        MockHttpSession before = new MockHttpSession();
        String oldId = before.getId();
        MvcResult me = mockMvc.perform(get("/api/admin/me").session(before)).andExpect(status().isUnauthorized()).andReturn();
        Cookie xsrf = me.getResponse().getCookie("XSRF-TOKEN");
        assertThat(xsrf).isNotNull();
        assertThat(xsrf.isHttpOnly()).isFalse();

        // 브라우저처럼 기존 세션 쿠키(JSESSIONID)를 들고 온 요청
        MvcResult ok = mockMvc.perform(login("10.0.1.1", USERNAME, PASSWORD).session(before).cookie(xsrf)
                        .header("X-XSRF-TOKEN", xsrf.getValue())
                        .with(r -> {
                            r.setRequestedSessionId(oldId);
                            r.setRequestedSessionIdValid(true);
                            return r;
                        }))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.username").value(USERNAME))
                .andReturn();
        MockHttpSession session = (MockHttpSession) ok.getRequest().getSession(false);
        assertThat(session).isNotNull();
        // 세션 고정 보호: 로그인하면 세션 id가 바뀐다
        assertThat(session.getId()).isNotEqualTo(oldId);

        mockMvc.perform(get("/api/admin/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(USERNAME));
        // 로그아웃(CSRF 필요) → 다시 401
        mockMvc.perform(post("/api/admin/logout").session(session).with(csrf())).andExpect(status().isNoContent());
        mockMvc.perform(get("/api/admin/me").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void adminLoginFailsWithGenericMessage() throws Exception {
        String wrongPassword = mockMvc.perform(login("10.0.2.1", USERNAME, "wrong-pass").with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.message").value("아이디 또는 비밀번호가 올바르지 않습니다"))
                .andReturn().getResponse().getContentAsString();
        String wrongUser = mockMvc.perform(login("10.0.2.1", "nobody", PASSWORD).with(csrf()))
                .andExpect(status().isUnauthorized())
                .andReturn().getResponse().getContentAsString();
        // 아이디가 틀렸는지 비밀번호가 틀렸는지 구분하지 않는다
        assertThat(wrongUser).isEqualTo(wrongPassword);
        mockMvc.perform(post("/api/admin/login").with(csrf()).with(r -> {
            r.setRemoteAddr("10.0.2.1");
            return r;
        })).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    }

    @Test
    void blocksAfterFiveFailures(CapturedOutput output) throws Exception {
        String ip = "10.0.3.1";
        for (int i = 1; i <= LoginAttemptService.MAX_FAILURES; i++) {
            mockMvc.perform(login(ip, USERNAME, "wrong-" + i).with(csrf())).andExpect(status().isUnauthorized());
        }
        // 6번째부터는 맞는 비밀번호여도 429
        mockMvc.perform(login(ip, USERNAME, PASSWORD).with(csrf()))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.code").value("TOO_MANY_ATTEMPTS"));
        // 다른 IP는 영향 없음
        mockMvc.perform(login("10.0.3.2", USERNAME, PASSWORD).with(csrf())).andExpect(status().isOk());
        assertThat(output).contains("[ADMIN] login fail ip=" + ip + " count=5").contains("[ADMIN] blocked ip=" + ip + " until=");
    }

    @Test
    void adminPostWithoutCsrfReturns403() throws Exception {
        mockMvc.perform(login("10.0.4.1", USERNAME, PASSWORD))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        // 잘못된 토큰도 403
        mockMvc.perform(login("10.0.4.1", USERNAME, PASSWORD).cookie(new Cookie("XSRF-TOKEN", "a")).header("X-XSRF-TOKEN", "b"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/logout").with(user(USERNAME).roles("ADMIN")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void publicInterviewApisWorkWithoutCsrfOrLogin() throws Exception {
        mockMvc.perform(get("/api/companies")).andExpect(status().isOk());
        mockMvc.perform(get("/api/regions")).andExpect(status().isOk());
        mockMvc.perform(get("/api/interviews/no-such-id"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("INTERVIEW_NOT_FOUND"));
        // POST도 CSRF 토큰 없이 컨트롤러까지 간다 (403이 아니라 검증·상태 오류)
        mockMvc.perform(post("/api/interviews").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/interviews/no-such-id/answers").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"questionId\":\"q1\",\"answer\":\"a\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/interviews/no-such-id/finish")).andExpect(status().isNotFound());
    }

    @Test
    void passwordNeverLogged(CapturedOutput output) throws Exception {
        // 우리 코드는 TRACE까지 켜고 확인. Spring Security 자체 DEBUG는 실패한 아이디를 찍으므로 운영 기본(INFO) 그대로
        LoggingSystem logging = LoggingSystem.get(getClass().getClassLoader());
        logging.setLogLevel("com.aiJob.ai_interview", LogLevel.TRACE);
        try {
            mockMvc.perform(login("10.0.5.1", USERNAME, "Wrong-Pass-Typed-1").with(csrf())).andExpect(status().isUnauthorized());
            mockMvc.perform(login("10.0.5.1", PASSWORD, PASSWORD).with(csrf())).andExpect(status().isUnauthorized());
            mockMvc.perform(login("10.0.5.1", USERNAME, PASSWORD).with(csrf())).andExpect(status().isOk());
        } finally {
            logging.setLogLevel("com.aiJob.ai_interview", null);
        }
        assertThat(output).contains("[ADMIN] login ok user=" + USERNAME + " ip=10.0.5.1").contains("[ADMIN] login fail ip=10.0.5.1 count=");
        assertThat(output).doesNotContain(PASSWORD).doesNotContain("Wrong-Pass-Typed-1").doesNotContain(HASH);
    }
}
