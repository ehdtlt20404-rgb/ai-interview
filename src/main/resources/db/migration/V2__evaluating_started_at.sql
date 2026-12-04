-- 평가 시작 시각. 서버가 LLM 평가 도중 죽어 EVALUATING에 남은 면접을 stale로 판단해 재평가를 허용하기 위함
ALTER TABLE interview ADD COLUMN evaluating_started_at TIMESTAMP;
