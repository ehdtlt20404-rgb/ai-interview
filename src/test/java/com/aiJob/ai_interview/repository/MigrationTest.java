package com.aiJob.ai_interview.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

/** Flyway 마이그레이션 단독 검증 (Spring 컨텍스트 없이 전용 H2 메모리 DB 사용). */
class MigrationTest {

    @Test
    void migrationV3_existingRowsBackfilled() throws Exception {
        String url = "jdbc:h2:mem:migration-" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1";

        // V2까지 적용된 기존 DB에 면접 1건이 있는 상태
        Flyway.configure().dataSource(url, "sa", "").target("2").load().migrate();
        try (Connection c = DriverManager.getConnection(url, "sa", "");
             Statement st = c.createStatement()) {
            st.executeUpdate("""
                    insert into interview (id, role, career, interview_type, level, question_count, status, version, created_at)
                    values ('old-1', '백엔드', 'Y1_3', 'TECH', 'NORMAL', 5, 'FINISHED', 0, CURRENT_TIMESTAMP)
                    """);
        }

        Flyway.configure().dataSource(url, "sa", "").load().migrate();

        try (Connection c = DriverManager.getConnection(url, "sa", "");
             Statement st = c.createStatement();
             ResultSet rs = st.executeQuery("""
                     select job_family, company_tier, skills, company_name, include_ai_question
                     from interview where id = 'old-1'
                     """)) {
            assertThat(rs.next()).isTrue();
            assertThat(rs.getString("job_family")).isEqualTo("IT");
            assertThat(rs.getString("company_tier")).isEqualTo("MID");
            assertThat(rs.getString("skills")).isEqualTo("[]");
            assertThat(rs.getString("company_name")).isNull();
            assertThat(rs.getBoolean("include_ai_question")).isFalse();
        }
    }
}
