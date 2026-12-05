package com.aiJob.ai_interview.repository;

import com.aiJob.ai_interview.domain.Interview;
import com.aiJob.ai_interview.domain.InterviewStatus;
import com.aiJob.ai_interview.dto.CompanyTier;
import com.aiJob.ai_interview.dto.query.InterviewSummary;
import java.time.LocalDateTime;
import java.util.List;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InterviewRepository extends JpaRepository<Interview, String> {

    /** 질문까지 한 번에 조회 (질문은 @OrderBy로 seq 순) */
    @Query("select distinct i from Interview i left join fetch i.questions where i.id = :id")
    Optional<Interview> findWithQuestionsById(@Param("id") String id);

    /**
     * 질문만 바뀌는 변경(답변 저장, 꼬리질문 삽입)에도 Interview.version을 올려서
     * 같은 면접에 대한 동시 변경을 낙관적 락으로 막는다.
     * fetch join을 하면 락이 version 없는 InterviewQuestion까지 걸려 실패하므로 Interview만 조회한다 (질문은 지연 로딩).
     */
    @Lock(LockModeType.OPTIMISTIC_FORCE_INCREMENT)
    @Query("select i from Interview i where i.id = :id")
    Optional<Interview> findForUpdateById(@Param("id") String id);

    Page<Interview> findAllByOrderByCreatedAtDesc(Pageable pageable);

    // ===== 조회·통계 (2-3) =====

    /**
     * 목록: 필요한 컬럼만 프로젝션 (resume·답변 본문은 읽지 않음). tier·pass는 null이면 필터 없음.
     * filterCompany=true면 companyIds(분야에 속한 카탈로그 회사)로 거른다 (빈 IN 목록을 피하려고 플래그를 따로 받는다).
     */
    @Query(value = """
            select new com.aiJob.ai_interview.dto.query.InterviewSummary(
                i.id, i.companyTier, i.companyName, i.career, i.role, i.status, i.total, i.pass, i.createdAt, i.companyId)
            from Interview i
            where (:tier is null or i.companyTier = :tier)
              and (:pass is null or i.pass = :pass)
              and (:filterCompany = false or i.companyId in :companyIds)
              and i.createdAt >= :fromTime and i.createdAt < :toTime
            order by i.createdAt desc, i.id desc
            """,
            countQuery = """
            select count(i) from Interview i
            where (:tier is null or i.companyTier = :tier)
              and (:pass is null or i.pass = :pass)
              and (:filterCompany = false or i.companyId in :companyIds)
              and i.createdAt >= :fromTime and i.createdAt < :toTime
            """)
    Page<InterviewSummary> findSummaries(@Param("tier") CompanyTier tier, @Param("pass") Boolean pass,
                                         @Param("filterCompany") boolean filterCompany,
                                         @Param("companyIds") List<String> companyIds,
                                         @Param("fromTime") LocalDateTime fromTime,
                                         @Param("toTime") LocalDateTime toTime, Pageable pageable);

    /**
     * 회사별 [companyId, 면접 수, FINISHED 수, FINISHED total 합, FINISHED 중 total 있는 수, FINISHED 합격 수].
     * 지역·분야는 DB 컬럼이 아니라 카탈로그로 묶는다 (빠른 모드 면접 = companyId 없음은 제외)
     */
    @Query("""
            select i.companyId, count(i),
                   sum(case when i.status = :finished then 1 else 0 end),
                   sum(case when i.status = :finished and i.total is not null then i.total else 0 end),
                   sum(case when i.status = :finished and i.total is not null then 1 else 0 end),
                   sum(case when i.status = :finished and i.pass = true then 1 else 0 end)
            from Interview i
            where i.createdAt >= :from and i.companyId is not null
            group by i.companyId
            """)
    List<Object[]> statsByCompany(@Param("from") LocalDateTime from, @Param("finished") InterviewStatus finished);

    /** tier별 [tier, 면접 수, FINISHED 수, FINISHED 평균 total, FINISHED 합격 수] */
    @Query("""
            select i.companyTier, count(i),
                   sum(case when i.status = :finished then 1 else 0 end),
                   avg(case when i.status = :finished then i.total else null end),
                   sum(case when i.status = :finished and i.pass = true then 1 else 0 end)
            from Interview i
            where i.createdAt >= :from
            group by i.companyTier
            """)
    List<Object[]> statsByTier(@Param("from") LocalDateTime from, @Param("finished") InterviewStatus finished);

    /** tier별 [tier, 꼬리질문 수] */
    @Query("""
            select i.companyTier, count(q)
            from InterviewQuestion q join q.interview i
            where i.createdAt >= :from and q.follow = true
            group by i.companyTier
            """)
    List<Object[]> followUpCountsByTier(@Param("from") LocalDateTime from);

    /** tier·answerLevel별 [tier, level, 답변 수] (분류된 답변만) */
    @Query("""
            select i.companyTier, q.answerLevel, count(q)
            from InterviewQuestion q join q.interview i
            where i.createdAt >= :from and q.answerLevel is not null
            group by i.companyTier, q.answerLevel
            """)
    List<Object[]> answerLevelCountsByTier(@Param("from") LocalDateTime from);
}
