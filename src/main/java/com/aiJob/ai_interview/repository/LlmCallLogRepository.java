package com.aiJob.ai_interview.repository;

import com.aiJob.ai_interview.domain.LlmCallLog;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LlmCallLogRepository extends JpaRepository<LlmCallLog, Long> {

    /** 일별·op별 [date, op, 호출 수, inTok 합, outTok 합, 평균 ms, 실패 수, 잘림 수] */
    @Query("""
            select cast(l.createdAt as LocalDate), l.op, count(l),
                   coalesce(sum(l.inTok), 0), coalesce(sum(l.outTok), 0), avg(l.ms),
                   sum(case when l.ok = false then 1 else 0 end),
                   sum(case when l.truncated = true then 1 else 0 end)
            from LlmCallLog l
            where l.createdAt >= :from
            group by cast(l.createdAt as LocalDate), l.op
            order by cast(l.createdAt as LocalDate) desc, l.op asc
            """)
    List<Object[]> dailyStats(@Param("from") LocalDateTime from);

    /** 일별 [date, 호출 수, inTok 합, outTok 합] (날짜 오름차순) */
    @Query("""
            select cast(l.createdAt as LocalDate), count(l), coalesce(sum(l.inTok), 0), coalesce(sum(l.outTok), 0)
            from LlmCallLog l
            where l.createdAt >= :from
            group by cast(l.createdAt as LocalDate)
            order by cast(l.createdAt as LocalDate) asc
            """)
    List<Object[]> dailyTotals(@Param("from") LocalDateTime from);

    /** op별 [op, 호출 수, 평균 ms, 실패 수, 잘림 수] */
    @Query("""
            select l.op, count(l), avg(l.ms),
                   sum(case when l.ok = false then 1 else 0 end),
                   sum(case when l.truncated = true then 1 else 0 end)
            from LlmCallLog l
            where l.createdAt >= :from
            group by l.op
            order by l.op asc
            """)
    List<Object[]> opStats(@Param("from") LocalDateTime from);

    /** 가장 오래된 호출 시각 ("전체" 기간의 시작) */
    @Query("select min(l.createdAt) from LlmCallLog l")
    LocalDateTime firstCreatedAt();
}
