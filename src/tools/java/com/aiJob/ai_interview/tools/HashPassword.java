package com.aiJob.ai_interview.tools;

import java.io.BufferedReader;
import java.io.Console;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

/**
 * 관리자 비밀번호 BCrypt 해시 생성: ./gradlew hashPassword
 * 비밀번호는 인자로 받지 않는다 (셸 기록·프로세스 목록에 남음). 콘솔에서 입력받고 화면에 표시하지 않으며, 해시만 출력한다.
 * Gradle이 콘솔을 넘겨 주지 못하는 환경이면 표준 입력으로 읽는다 (그때는 입력이 보일 수 있다고 알린다).
 * 안내 문구는 콘솔 코드 페이지(cp949/UTF-8)와 상관없이 보이도록 ASCII
 */
public final class HashPassword {

    static final int MIN_LENGTH = 8;

    private HashPassword() {
    }

    public static void main(String[] args) throws IOException {
        if (args.length > 0) {
            System.err.println("Do not pass the password as an argument. Run without arguments to be prompted.");
            System.exit(2);
        }
        char[] password = read("Admin password: ");
        char[] again = read("Repeat: ");
        try {
            if (password == null || again == null || !Arrays.equals(password, again)) {
                System.err.println("The two entries do not match.");
                System.exit(1);
            }
            if (password.length < MIN_LENGTH) {
                System.err.println("Password must be at least " + MIN_LENGTH + " characters.");
                System.exit(1);
            }
            // 해시만 표준 출력으로 (ADMIN_PASSWORD_HASH 값)
            System.out.println(new BCryptPasswordEncoder().encode(new String(password)));
        } finally {
            if (password != null) {
                Arrays.fill(password, '\0');
            }
            if (again != null) {
                Arrays.fill(again, '\0');
            }
        }
    }

    private static BufferedReader stdin;

    private static char[] read(String prompt) throws IOException {
        Console console = System.console();
        if (console != null) {
            return console.readPassword(prompt);
        }
        if (stdin == null) {
            System.err.println("(No console available: reading from standard input. Your input may be visible on screen.)");
            stdin = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        }
        System.err.print(prompt);
        System.err.flush();
        String line = stdin.readLine();
        return line == null ? null : line.toCharArray();
    }
}
