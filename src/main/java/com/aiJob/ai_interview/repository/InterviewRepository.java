package com.aiJob.ai_interview.repository;

import com.aiJob.ai_interview.domain.Interview;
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
}
