# 작업 규칙
- 단계(STEP) 단위로 작업하고, 끝나면 보고 후 대기
- 보고 형식: [STEP n] 내용 / 변경 파일 / 테스트 결과(통과 x/총 y) / 기동 확인(O/X)
- 단계 완료 조건(./gradlew test 전체 통과 + bootRun 기동 확인)을 만족하면
  docs/dev-log.md 갱신 후 자동으로 git add . && git commit 까지 하고 커밋 해시를 보고
- 테스트 실패 또는 기동 실패면 커밋하지 말고 원인 보고
- 커밋 메시지: feat:/fix:/test:/chore:/docs: 접두어, 한글 요약 1줄 + 변경 요약 bullet
- push는 절대 하지 말 것 (내가 직접 함)
- 실제 Anthropic API 호출 금지. bootRun은 ANTHROPIC_API_KEY=dummy로
- 메서드명(테스트 포함)은 영어
- Spring Boot 4.2.0, Jackson 3(tools.jackson) 사용. com.fasterxml 금지
- API 키·비밀값을 코드, 로그, 커밋에 넣지 말 것

# 프론트엔드 (frontend/)
- 프론트 작업 완료 조건: frontend에서 npm run lint, npm run test, npm run build 모두 통과
- 백엔드 수정이 없으면 ./gradlew test·bootRun 확인 생략 가능, 백엔드도 수정했으면 둘 다
- 프론트 테스트도 실제 백엔드/LLM 호출 금지 (MSW mock만, 핸들러 없는 요청은 테스트 실패로 처리)
