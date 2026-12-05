package com.aiJob.ai_interview.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.authentication.logout.CookieClearingLogoutHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.aiJob.ai_interview.dto.ErrorResponse;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 관리자 로그인·로그아웃·내 정보 (JSON). 실패 응답은 아이디·비밀번호 중 무엇이 틀렸는지 구분하지 않는다.
 * 로그에는 아이디(성공 시)·IP·실패 수만 남기고 비밀번호·해시는 절대 남기지 않는다
 */
@RestController
@RequestMapping("/api/admin")
public class AdminAuthController {

    private static final Logger log = LoggerFactory.getLogger(AdminAuthController.class);

    static final String INVALID_CREDENTIALS = "INVALID_CREDENTIALS";
    static final String TOO_MANY_ATTEMPTS = "TOO_MANY_ATTEMPTS";
    static final String INVALID_CREDENTIALS_MESSAGE = "아이디 또는 비밀번호가 올바르지 않습니다";
    static final String TOO_MANY_ATTEMPTS_MESSAGE = "로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요";

    /** 로그인 요청. toString에 비밀번호가 나오지 않게 직접 정의 */
    public record LoginRequest(String username, String password) {
        @Override
        public String toString() {
            return "LoginRequest[username=" + username + ", password=<hidden>]";
        }
    }

    public record AdminMe(boolean authenticated, String username) {
    }

    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository contextRepository;
    private final SessionAuthenticationStrategy sessionStrategy;
    private final LoginAttemptService attempts;
    private final Clock clock;
    private final SecurityContextHolderStrategy holder = SecurityContextHolder.getContextHolderStrategy();

    public AdminAuthController(AuthenticationManager authenticationManager, SecurityContextRepository contextRepository,
                               SessionAuthenticationStrategy sessionStrategy, LoginAttemptService attempts,
                               Clock clock) {
        this.authenticationManager = authenticationManager;
        this.contextRepository = contextRepository;
        this.sessionStrategy = sessionStrategy;
        this.attempts = attempts;
        this.clock = clock;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody(required = false) LoginRequest body, HttpServletRequest request,
                                   HttpServletResponse response) {
        String ip = request.getRemoteAddr();
        Optional<Instant> blocked = attempts.blockedUntil(ip);
        if (blocked.isPresent()) {
            log.info("[ADMIN] blocked ip={} until={}", ip, blocked.get());
            return tooMany(blocked.get());
        }
        String username = body == null ? null : body.username();
        String password = body == null ? null : body.password();
        Authentication auth;
        try {
            auth = authenticationManager.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(
                    username == null ? "" : username, password == null ? "" : password));
        } catch (AuthenticationException e) {
            LoginAttemptService.Failure failure = attempts.recordFailure(ip);
            log.info("[ADMIN] login fail ip={} count={}", ip, failure.count());
            if (failure.blocked()) {
                log.warn("[ADMIN] blocked ip={} until={}", ip, failure.blockedUntil());
            }
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(new ErrorResponse(INVALID_CREDENTIALS, INVALID_CREDENTIALS_MESSAGE));
        }
        attempts.recordSuccess(ip);
        // 세션 고정 보호: 로그인 전 세션이 있으면 id를 바꾼다 → 새 컨텍스트를 세션에 저장
        sessionStrategy.onAuthentication(auth, request, response);
        SecurityContext context = holder.createEmptyContext();
        context.setAuthentication(auth);
        holder.setContext(context);
        contextRepository.saveContext(context, request, response);
        log.info("[ADMIN] login ok user={} ip={}", auth.getName(), ip);
        return ResponseEntity.ok(new AdminMe(true, auth.getName()));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(Authentication auth, HttpServletRequest request, HttpServletResponse response) {
        new SecurityContextLogoutHandler().logout(request, response, auth);
        new CookieClearingLogoutHandler("JSESSIONID").logout(request, response, auth);
        log.info("[ADMIN] logout user={}", auth == null ? "-" : auth.getName());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    public AdminMe me(Authentication auth) {
        return new AdminMe(true, auth.getName());
    }

    private ResponseEntity<ErrorResponse> tooMany(Instant until) {
        long seconds = Math.max(1, Duration.between(clock.instant(), until).toSeconds());
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(seconds))
                .body(new ErrorResponse(TOO_MANY_ATTEMPTS, TOO_MANY_ATTEMPTS_MESSAGE));
    }
}
