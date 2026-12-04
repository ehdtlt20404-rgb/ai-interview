-- 2단계 초기 스키마 (H2 MySQL 모드 / MySQL 호환 문법)

CREATE TABLE interview (
    id             VARCHAR(36)  NOT NULL,
    role           VARCHAR(50)  NOT NULL,
    career         VARCHAR(20)  NOT NULL,
    interview_type VARCHAR(20)  NOT NULL,
    level          VARCHAR(20)  NOT NULL,
    question_count INT          NOT NULL,
    resume         TEXT,
    status         VARCHAR(20)  NOT NULL,
    total          INT,
    pass           BOOLEAN,
    summary        TEXT,
    strengths      TEXT,
    weaknesses     TEXT,
    version        BIGINT       NOT NULL DEFAULT 0,
    created_at     TIMESTAMP    NOT NULL,
    finished_at    TIMESTAMP,
    PRIMARY KEY (id)
);
CREATE INDEX idx_interview_created_at ON interview (created_at);

CREATE TABLE interview_question (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    interview_id VARCHAR(36)  NOT NULL,
    seq          INT          NOT NULL,
    qid          VARCHAR(20)  NOT NULL,
    category     VARCHAR(10)  NOT NULL,
    question     VARCHAR(500) NOT NULL,
    intent       VARCHAR(200),
    follow       BOOLEAN      NOT NULL,
    parent_qid   VARCHAR(20),
    answer       TEXT,
    answered_at  TIMESTAMP,
    score        INT,
    feedback     TEXT,
    better       TEXT,
    PRIMARY KEY (id),
    CONSTRAINT uk_interview_question_qid UNIQUE (interview_id, qid),
    CONSTRAINT fk_interview_question_interview FOREIGN KEY (interview_id) REFERENCES interview (id)
);
CREATE INDEX idx_interview_question_seq ON interview_question (interview_id, seq);

CREATE TABLE llm_call_log (
    id           BIGINT      NOT NULL AUTO_INCREMENT,
    interview_id VARCHAR(36),
    op           VARCHAR(20),
    model        VARCHAR(50),
    in_tok       INT,
    out_tok      INT,
    max_tok      INT,
    ms           INT,
    retry        INT,
    ok           BOOLEAN,
    truncated    BOOLEAN,
    created_at   TIMESTAMP,
    PRIMARY KEY (id)
);
CREATE INDEX idx_llm_call_log_created_at ON llm_call_log (created_at);
CREATE INDEX idx_llm_call_log_interview_id ON llm_call_log (interview_id);
