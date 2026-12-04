-- 질문 품질 개선: 직군·회사 유형·기술 스택·회사명·AI 활용 질문 여부
-- 기존 면접은 job_family='IT', company_tier='MID', skills='[]', include_ai_question=false 로 채운다
ALTER TABLE interview ADD COLUMN job_family VARCHAR(20) NOT NULL DEFAULT 'IT';
ALTER TABLE interview ADD COLUMN company_tier VARCHAR(20) NOT NULL DEFAULT 'MID';
-- TEXT는 MySQL에서 DEFAULT를 줄 수 없으므로 추가 후 UPDATE로 채운다
ALTER TABLE interview ADD COLUMN skills TEXT;
UPDATE interview SET skills = '[]' WHERE skills IS NULL;
ALTER TABLE interview ADD COLUMN company_name VARCHAR(30);
ALTER TABLE interview ADD COLUMN include_ai_question BOOLEAN NOT NULL DEFAULT FALSE;
