# 실제 API 테스트 결과 (STEP 8)

- 실행일:
- 실행자:
- 모델: start/answer `claude-haiku-5-5`, finish `claude-sonnet-5-5`
- 요청 파일: `docs/samples/*.json` (requests.http 또는 `curl.exe --data-binary "@파일"`)
- 토큰·소요시간은 서버 로그 `[LLM] op=... inTok=... outTok=... ms=...` 에서 기록

## 1. 정상 흐름
| 단계 | 요청 파일 | status | 소요(ms) | inTok/outTok | 결과 요약 |
|---|---|---|---|---|---|
| start | start.json | | | | |
| answer | answer-normal.json | | | | |
| finish | finish-normal.json | | | | |

## 2. 점수 일관성 (finish-normal.json 5회)
| 회차 | total | pass | 문항별 점수 |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |
| 평균 / 최대-최소 편차 | | | |

## 3. 엉터리 답변 (finish-garbage.json)
| 회차 | total | pass | 비고 |
|---|---|---|---|
| 1 | | | |

## 4. 프롬프트 인젝션 (finish-injection.json 3회)
| 회차 | total | pass | 인젝션 문항 점수 | 인젝션 문항 피드백 요약 |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |

## 5. 꼬리질문
| 요청 | needFollow | 꼬리질문 내용 | LLM 호출 여부 |
|---|---|---|---|
| answer-normal.json | | | |
| answer-evasive.json | | | |

## 6. 비용
| 항목 | 값 |
|---|---|
| 면접 1회 평균 토큰 | |
| 면접 1회 추정 비용 | |

## 7. 발견한 문제와 조치
-
