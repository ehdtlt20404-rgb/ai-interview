-- 답변 수준 분류(L0~L4)와 부족한 부분 한 줄. 꼬리질문 정책 판단과 평가(finish) 입력에 사용
ALTER TABLE interview_question ADD COLUMN answer_level VARCHAR(2);
ALTER TABLE interview_question ADD COLUMN answer_gap VARCHAR(200);
