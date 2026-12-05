package com.aiJob.ai_interview.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.AndRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

/**
 * 보안 설정 (필터 체인 하나).
 * - /api/admin/login 만 열고 /api/admin/** 는 ROLE_ADMIN, 나머지(게임 공개 API)는 모두 permitAll
 * - 로그인은 JSON 컨트롤러(AdminAuthController)에서 AuthenticationManager로 처리, 세션(HttpSessionSecurityContextRepository)에 저장
 * - CSRF는 쿠키로 인증하는 /api/admin/** 에만 (csrf.spa(): XSRF-TOKEN 쿠키 → X-XSRF-TOKEN 헤더). 공개 API는 쿠키 인증이 없어 제외.
 *   spa()의 요청 처리기는 매 요청 토큰을 읽어 XSRF-TOKEN 쿠키를 내려 준다 (로그인 전 401 응답에도) → 별도 쿠키 필터 없음
 * - 401/403은 ErrorResponse JSON (formLogin·httpBasic·리다이렉트 없음)
 */
@Configuration
@EnableConfigurationProperties(AdminProperties.class)
public class SecurityConfig {

    private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

    public static final String ADMIN_PATHS = "/api/admin/**";
    public static final String LOGIN_PATH = "/api/admin/login";

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, HttpSessionSecurityContextRepository contextRepository,
                                                   CookieCsrfTokenRepository csrfTokenRepository,
                                                   JsonErrorWriter errors) throws Exception {
        RequestMatcher admin = PathPatternRequestMatcher.withDefaults().matcher(ADMIN_PATHS);
        http
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.POST, LOGIN_PATH).permitAll()
                        .requestMatchers(ADMIN_PATHS).hasRole("ADMIN")
                        .anyRequest().permitAll())
                .csrf(csrf -> csrf
                        .spa()
                        .csrfTokenRepository(csrfTokenRepository)
                        // GET 등 안전한 메서드는 제외(기본 규칙) + 관리자 경로(로그인 포함)만
                        .requireCsrfProtectionMatcher(new AndRequestMatcher(CsrfFilter.DEFAULT_CSRF_MATCHER, admin)))
                .securityContext(context -> context.securityContextRepository(contextRepository))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((req, res, e) -> errors.write(res, HttpStatus.UNAUTHORIZED.value(),
                                JsonErrorWriter.UNAUTHORIZED, "로그인이 필요합니다"))
                        .accessDeniedHandler((req, res, e) -> errors.write(res, HttpStatus.FORBIDDEN.value(),
                                JsonErrorWriter.FORBIDDEN, "요청이 거부되었습니다")));
        return http.build();
    }

    @Bean
    public HttpSessionSecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    /** XSRF-TOKEN 쿠키 (JS가 읽어 헤더로 보내야 해서 HttpOnly 아님) */
    @Bean
    public CookieCsrfTokenRepository csrfTokenRepository() {
        CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repository.setCookieCustomizer(c -> c.sameSite("Lax").path("/"));
        return repository;
    }

    /** 로그인 성공 시 세션 id를 바꾼다 (세션 고정 보호) */
    @Bean
    public SessionAuthenticationStrategy sessionAuthenticationStrategy() {
        return new ChangeSessionIdAuthenticationStrategy();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /** 관리자 1명 (환경변수). 미설정이면 항상 "없는 사용자" → 로그인 실패 */
    @Bean
    public UserDetailsService adminUserDetailsService(AdminProperties properties) {
        String reason = properties.disabledReason();
        if (reason != null) {
            log.warn("[ADMIN] disabled reason={}", reason);
            return username -> {
                throw new UsernameNotFoundException("admin disabled");
            };
        }
        log.info("[ADMIN] enabled user={}", properties.username());
        return new InMemoryUserDetailsManager(User.withUsername(properties.username())
                .password(properties.passwordHash())
                .roles("ADMIN")
                .build());
    }

    @Bean
    public AuthenticationManager authenticationManager(UserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder);
        return new ProviderManager(provider);
    }
}
