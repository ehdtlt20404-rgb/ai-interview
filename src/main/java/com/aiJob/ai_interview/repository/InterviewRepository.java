package com.aiJob.ai_interview.repository;

import com.aiJob.ai_interview.domain.Interview;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InterviewRepository extends JpaRepository<Interview, String> {

    /** 질문까지 한 번에 조회 (질문은 @OrderBy로 seq 순) */
    @Query("select distinct i from Interview i left join fetch i.questions where i.id = :id")
    Optional<Interview> findWithQuestionsById(@Param("id") String id);

    Page<Interview> findAllByOrderByCreatedAtDesc(Pageable pageable);
}
