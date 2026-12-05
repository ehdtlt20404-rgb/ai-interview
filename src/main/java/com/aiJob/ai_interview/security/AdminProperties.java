package com.aiJob.ai_interview.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 관리자 계정 (환경변수 ADMIN_USERNAME, ADMIN_PASSWORD_HASH). DB 사용자 테이블은 없다.
 * 둘 중 하나라도 없거나 해시가 BCrypt 형식이 아니면 관리자 로그인은 항상 실패한다 (기동은 정상).
 *
 * @param username     관리자 아이디
 * @param passwordHash BCrypt 해시 ($2a$/$2b$/$2y$). 원문 비밀번호는 어디에도 두지 않는다
 */
@ConfigurationProperties(prefix = "admin")
public record AdminProperties(String username, String passwordHash) {

    private static final java.util.regex.Pattern BCRYPT = java.util.regex.Pattern.compile("^\\$2[aby]\\$\\d{2}\\$.{53}$");

    /** 로그인을 받을 수 없는 이유 (가능하면 null) */
    public String disabledReason() {
        if (isBlank(username) || isBlank(passwordHash)) {
            return "no-credentials";
        }
        if (!BCRYPT.matcher(passwordHash).matches()) {
            return "invalid-hash";
        }
        return null;
    }

    public boolean enabled() {
        return disabledReason() == null;
    }

    /** 해시가 로그·toString에 찍히지 않게 */
    @Override
    public String toString() {
        return "AdminProperties[username=" + username + ", passwordHash=" + (isBlank(passwordHash) ? "<empty>" : "<set>") + "]";
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }
}
