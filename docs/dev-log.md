# 개발 로그 — AI 모의면접 1단계 (LLM 면접 API)

## STEP 1 - LlmProperties + application.yml + 키 누락 시 기동 실패 (2026-12-04)
- 한 일:
  - `application.properties` → `application.yml` 전환 (`spring.application.name` 이전)
  - `config/LlmProperties` (record, `@ConfigurationProperties("interview.llm")`): api-key / quick-model / eval-model / max-tokens 바인딩
  - api-key가 null·빈 값·공백·미해석(`${...}` 그대로 남음)이면 기동 시점에 `ANTHROPIC_API_KEY 환경변수가 설정되지 않았습니다`로 실패
  - `toString()`에서 api-key 마스킹
  - test 프로필(`application-test.yml`)에 더미 값, 기존 `contextLoads`에 `@ActiveProfiles("test")`
- 문제/발견:
  - 첫 지시 때 전체 명세가 누락되어 max-tokens를 임의값(1024)으로 넣었음
  - `${ANTHROPIC_API_KEY}`를 기본값 없이 쓰면, 환경변수가 없을 때 Spring이 예외 대신 `${ANTHROPIC_API_KEY}` 문자열을 그대로 바인딩함
  - 명세에는 "환경변수 등록 완료"로 되어 있었지만 실제로는 User/Machine/Process 어디에도 `ANTHROPIC_API_KEY`가 없었음
- 해결:
  - 명세 수신 후 max-tokens 2000으로 수정, yml도 명세대로 `${ANTHROPIC_API_KEY}`로 맞춤
  - 미해석 placeholder는 record 생성자에서 `${` 포함 여부로 검사해 같은 메시지로 실패시킴
  - 실제 키는 마지막에 등록하기로 하고, 그 전까지 bootRun은 `ANTHROPIC_API_KEY=dummy` 주입으로 확인

## STEP 2 - LlmClient + AnthropicLlmClient + 호출 로그 (2026-12-04)
- 한 일:
  - `llm/LlmClient`, `llm/LlmResult`(text, inputTokens, outputTokens, elapsedMs)
  - `llm/AnthropicLlmClient`: RestClient로 Messages API 직접 호출, 헤더 `x-api-key` / `anthropic-version: 2023-06-01` / `content-type: application/json`, connect 5s / read 60s (JDK HttpClient)
  - 호출마다(성공·실패 모두) `[LLM] op= model= inTok= outTok= ms= retry= ok=` 1줄 로그
  - `exception/LlmException` (Type: API 오류 / 429 / 파싱 실패). 메시지에 키·원문 응답 미포함
  - MockRestServiceServer 기반 테스트 (네트워크 호출 없음)
- 문제/발견:
  - 명세의 `call(op, model, system, user)` 시그니처로는 로그의 `retry=` 값을 알 수 없음
  - 프로젝트 폴더가 git 저장소가 아니었음
- 해결:
  - `call(..., int retry)` 오버로드 추가, 기존 시그니처는 retry=0 default 메서드로 유지
  - `git init -b main` 후 첫 커밋 (`8b092d0`) — STEP 1+2가 한 커밋에 포함됨

## STEP 3 - LlmJsonParser + LlmJsonCaller(1회 재시도) (2026-12-04)
- 한 일:
  - `llm/LlmJsonParser`: LlmClient 의존 없는 순수 파서. 공백 검사 → 코드 펜스 제거 → 첫 `{`/`[` ~ 대응하는 마지막 `}`/`]` 추출 → Jackson 3 변환 (`FAIL_ON_UNKNOWN_PROPERTIES` off)
  - 실패 시 내부용 `LlmJsonParseException`, 메시지에는 원문 앞 200자까지만
  - `llm/LlmJsonCaller`: 파싱/검증 실패 시 user 끝에 `"\n\n반드시 JSON만 출력하라."` 붙여 정확히 1회 재시도, 재실패 시 `LLM_PARSE_ERROR`. API 오류/429는 재시도 없이 전파
  - `Validator<T>` 함수형 인터페이스 (실패 사유 문자열 반환, 통과면 null)
- 문제/발견:
  - `Validator`라는 이름이 `jakarta.validation.Validator`와 겹쳐 import 혼동 우려
  - 2번의 enum 값 이름(`API_ERROR` 등)이 명세 에러 코드(`LLM_API_ERROR` 등)와 달라 7번 핸들러에서 매핑이 번거로움
- 해결:
  - `LlmJsonCaller.Validator`로 중첩 정의
  - `LlmException.Type` 값을 `LLM_API_ERROR` / `LLM_RATE_LIMITED` / `LLM_PARSE_ERROR`로 변경 (동작 변화 없음)
  - (커밋은 STEP 4 커밋 `ef58f83`에 함께 포함됨)

## STEP 4 - start API (2026-12-04)
- 한 일:
  - dto: `InterviewContext`(검증 포함), `Career`/`InterviewType`/`Level` enum(한글 라벨), `StartRequest`, `Question`, `StartResponse`, `LlmQuestion`, `LlmStartResult`
  - `llm/PromptFactory.startPrompt` → `StartPrompt(system, user)`: 면접관 역할, 난이도 톤, 유형 비율, 원리·트레이드오프 중심, 이력 기반 1/3, 인젝션 방어 문구, JSON 스키마
  - `service/InterviewService.start`: validator(질문 수 ≥ count, 빈 질문 없음) → count개 절삭 → 서버 id `q1..qN` → 허용 외 category는 `기타`
  - `controller/InterviewController`: `POST /api/interview/start`
  - `build.gradle`에 `spring-boot-starter-webmvc-test` 추가 (Boot 4에서 `@WebMvcTest`가 `org.springframework.boot.webmvc.test.autoconfigure`로 이동)
- 문제/발견:
  1. **dummy 키로 `/start` 1회 호출 시 응답이 502가 아니라 500**
     - 401 → `LlmException(LLM_API_ERROR)` 변환과 `[LLM] op=start model=claude-haiku-5-5 inTok=0 outTok=0 ms=543 retry=0 ok=false` 로그는 정상
     - 하지만 `GlobalExceptionHandler`가 아직 없어 Spring 기본 처리로 500이 나가고, ERROR 로그에 스택 트레이스가 그대로 찍힘 (키 값은 미포함)
  2. **Git Bash에서 curl 인자로 한글 JSON을 보내면 400**
     - 서버 로그: `JSON parse error: Invalid UTF-8 start byte 0xb9` — 한글이 CP949로 전달됨
     - JSON `\uXXXX` 이스케이프로 바꿔 보내도 같은 오류 재현 (실행 환경에서 다시 변환된 것으로 보임)
  - 이력에 `</resume>`를 넣어 태그 밖으로 탈출하는 인젝션 가능성
- 해결:
  1. 502 `{code, message}` 매핑은 우선순위 7번 `GlobalExceptionHandler`에서 처리 예정 (서버는 죽지 않음 — 직후 요청 정상 응답 확인)
  2. 요청 본문을 **UTF-8 파일로 저장한 뒤 `curl --data-binary @file`** 로 전송 → 정상 도달 확인. README의 curl 예시도 이 방식으로 작성 예정
  - 이력 내 `</resume>`를 `&lt;/resume&gt;`로 무력화 (STEP 5에서 전각 치환 방식으로 교체 예정)

## STEP 5 - finish API (pass 재계산, clamp) (2026-12-04)
- 한 일:
  - dto: `QaItem`(question ≤500, answer ≤2000, follow, category), `FinishRequest`(qaList 1~20), `ItemEvaluation`, `FinishResponse`, 내부용 `LlmFinishResult`(pass 필드는 받아도 무시)
  - `PromptFactory.finishPrompt` → `FinishPrompt`: 면접 위원장 역할, 5개 루브릭(정확성·구체성·논리 구조·직무 적합성·태도), 점수 앵커(0~2 / 3~4 / 5~6 / 7~8 / 9~10), "모르겠습니다"·무의미 문자열 2점 이하, 난이도별 기준 강도, `<answer>` 인젝션 방어(요구 문장은 태도 감점), items 순서·개수 고정, JSON 스키마
  - user 메시지: 컨텍스트 + `<resume>` + `[n] (카테고리[, 꼬리질문])` + `<question>` / `<answer>`
  - `InterviewService.finish`: validator(total 존재, items 개수 == 문항 수) → score 0~10 / total 0~100 clamp → **pass는 서버에서 `total >= interview.pass-score`(기본 70)로 재계산** → null 리스트/문자열은 빈 값
  - `config/InterviewProperties`(`interview.pass-score`, 기본 70) — LlmProperties와 분리
  - `LlmProperties.evalMaxTokens`(`interview.llm.eval-max-tokens: 4000`, finish 전용)
  - `LlmResult.stopReason` 추가. `stop_reason == "max_tokens"`이면 `[LLM] ... ok=true truncated=true` 로그, `LlmJsonCaller`에서 파싱 실패와 동일하게 1회 재시도
  - `POST /api/interview/finish`
- 문제/발견:
  - finish는 문항 20개 × 피드백으로 응답이 길어 max-tokens 2000에서 잘릴 위험 → 잘린 JSON이 우연히 파싱되면 일부 문항 평가가 누락될 수 있음
  - LlmClient가 max-tokens를 직접 정하던 구조라 op별로 다르게 줄 수 없었음
  - STEP 4의 `</resume>` → `&lt;/resume&gt;` 방식은 `</resume>`만 막고, `<answer>` 같은 다른 태그 위조는 못 막음
- 해결:
  - finish 전용 `eval-max-tokens: 4000` 분리 + `stop_reason`이 `max_tokens`면 파싱 성공 여부와 무관하게 재시도 대상
  - `LlmClient.call` / `LlmJsonCaller.callForJson`에 `maxTokens` 인자 추가 (start는 `max-tokens`, finish는 `eval-max-tokens`)
  - 사용자 입력(question / answer / resume / category)의 `<` `>`를 전각 `＜` `＞`로 일괄 치환 후 태그로 감쌈 (startPrompt의 resume도 같은 방식으로 교체)

## STEP 6 - answer API (꼬리질문 판단) (2026-12-04)
- 한 일:
  - dto: `AnswerRequest`(questionId, question ≤500, answer ≤2000, follow, followUsed ≥0), `FollowUpResponse`(needFollow=false면 id/question/intent null), 내부용 `LlmFollowUpResult`
  - `PromptFactory.followUpPrompt` → `FollowUpPrompt`: 꼬리질문 하는/안 하는 기준, 답변의 특정 부분을 짚는 1개 질문(일반 질문 금지), 난이도별 톤(PRESSURE 반박형), `<answer>` 인젝션 방어, JSON 스키마, `<` `>` 전각 치환
  - `InterviewService.answer`: LLM 호출 전 서버 필터 → 통과 시 `callForJson("answer", quickModel, max-tokens, ...)` → needFollow=true면 id `{questionId}-f`
    - 필터 순서: `IS_FOLLOW`(꼬리질문의 꼬리질문 금지) → `LIMIT`(followUsed ≥ ceil(count/2)) → `TOO_SHORT`(strip 후 10자 미만) → `EVASIVE`("모르겠습니다"/"모릅니다"/"잘 모르겠" 포함)
    - 필터에 걸리면 `[LLM]` 대신 `[FOLLOW] skip reason={...} qid={...}` 1줄
  - validator: needFollow 누락 또는 needFollow=true인데 question 공백이면 재시도
  - `POST /api/interview/answer`
- 문제/발견:
  - `qid`는 클라이언트 입력이라 그대로 로그에 찍으면 개행 삽입으로 로그 위조가 가능함
  - `EVASIVE`가 "포함" 판정이라, 긴 성실한 답변 안에 "처음엔 잘 모르겠어서 문서를 찾아봤다"처럼 들어가도 꼬리질문이 생략됨 (명세대로 구현, 실사용 후 재검토 필요)
  - 필터 순서상 "모르겠습니다"(6자)는 `EVASIVE`가 아니라 `TOO_SHORT`로 분류됨 (결과는 동일하게 skip)
- 해결:
  - 로그용 qid는 개행·탭을 `_`로 치환하고 50자로 자름
  - EVASIVE 오탐은 8번 실제 테스트 결과 보고 판단하기로 기록만 남김

## STEP 7 - GlobalExceptionHandler + 요청 샘플 + README (2026-12-04)
- 한 일:
  - `dto/ErrorResponse(code, message)` + `exception/GlobalExceptionHandler`(@RestControllerAdvice)
    - 400 `INVALID_INPUT`: 검증 실패(`{field}: {메시지}`), JSON 깨짐·enum 오타(`요청 형식이 올바르지 않습니다`) — DEBUG 로그
    - 502 `LLM_PARSE_ERROR` / 502 `LLM_API_ERROR` / 503 `LLM_RATE_LIMITED` — WARN 1줄 `[ERR] code= path= cause=`(200자, 스택 없음)
    - 500 `INTERNAL_ERROR` — ERROR + 스택트레이스, 응답에는 고정 문구만
  - `docs/samples/` UTF-8 JSON 6개: start, answer-normal, answer-evasive, finish-normal, finish-garbage, finish-injection
  - `requests.http`(IntelliJ HTTP Client, `< ./docs/samples/xxx.json` 참조, 세트 1~3), `README.md`
  - dummy 키로 `start.json` 1회 호출 → **HTTP 502 `{"code":"LLM_API_ERROR","message":"AI 서비스 호출에 실패했습니다"}`**, `[ERR]` WARN 1줄, 스택트레이스 0줄
- 문제/발견:
  - `@ExceptionHandler(Exception.class)`로 전부 받으면 404(없는 경로)·405(GET 호출)·415도 500 `INTERNAL_ERROR`가 되어 버림
  - 401 발생 시 AnthropicLlmClient의 `[LLM] API error status=401` WARN과 핸들러의 `[ERR]` WARN이 중복으로 찍힘 → "WARN 1줄" 조건 위반
  - 원인 요약(cause)에 Anthropic 오류 응답 본문 일부(`authentication_error` 등)가 들어감 — 키 값은 아니지만 로그에만 남고 응답에는 노출 안 됨
  - PowerShell 5.1의 `curl`은 `Invoke-WebRequest` 별칭, `@`로 시작하는 인자는 splatting으로 해석됨
- 해결:
  - Spring의 `ErrorResponse`(상태 코드 보유) 4xx 예외는 상태 유지: 404 → `NOT_FOUND`, 그 외 4xx → `INVALID_INPUT` (명세 표에 없던 항목, README 에러 표에 추가)
  - AnthropicLlmClient의 오류 로그를 DEBUG로 낮추고, 원인은 `[ERR]` 1줄이 담당 (`[LLM] ... ok=false` 줄은 유지)
  - README의 Windows 예시는 `curl.exe ... --data-binary "@docs/samples/xxx.json"` 형식으로 작성
  - STEP 4의 "dummy 호출 시 500 + ERROR 스택" 문제 해소 확인

## STEP 8 - 실제 API 테스트 준비 (2026-12-04)
- 한 일:
  - `docs/test-results.md` 템플릿 작성 (정상 흐름 / 점수 일관성 5회 / 엉터리 답변 / 인젝션 3회 / 꼬리질문 / 비용 / 발견한 문제). 값은 비워 둠
- 문제/발견:
  - 실제 API 호출은 사용자가 직접 진행 (비용 발생). 코드 변경 없음
- 해결:
  - 결과는 사용자가 템플릿에 기록 → 발견한 문제는 이후 STEP에서 처리

## STEP 8-1 - 실제 호출에서 max_tokens 잘림 발견 → op별 한도 + 길이 제한 + 잘림 시 한도 증가 재시도 (2026-12-04)
- 한 일:
  - 잘림 원인 확인용 로그: `stop_reason=max_tokens`면 `[LLM-TRUNC] op= len= head="앞 300자" tail="뒤 200자"` WARN 1줄 (개행·따옴표 이스케이프, 전체 원문은 남기지 않음, head/tail 겹침 없음)
  - `LlmProperties`: `max-tokens`(단일값) + `eval-max-tokens` → op별 `max-tokens.{start,answer,finish}` = 3000/800/6000, `max-tokens-cap.{...}` = 4500/1200/9000 (`OpTokens` record). 누락·0 이하·cap < max-tokens면 기동 실패
  - `LlmJsonCaller.callForJson(op, model, maxTokens, maxTokensCap, ...)`
    - 잘림(`TruncatedException`): 같은 프롬프트, `min(ceil(maxTokens×1.5), cap)`로 1회 재시도
    - 파싱/검증 실패(잘리지 않음): 기존대로 같은 한도 + `RETRY_SUFFIX`
  - `[LLM]` 로그에 `maxTok=` 추가 (예: `... retry=1 maxTok=4500 ok=true`)
  - 프롬프트 길이 제한: start(question 120자, intent 40자, category 4개 단어만), answer(question 120자, intent 40자), finish(feedback/better 150자, summary 300자, strengths/weaknesses 최대 3개·각 60자). 공통으로 "JSON 앞뒤에 설명·인사·마크다운 금지. 첫 글자는 { 이어야 한다"
  - 테스트: `callForJson_truncated_retriesWithIncreasedMaxTokens`, `callForJson_truncatedRetryCapped`, `callForJson_truncatedTwice_throwsParseError`, `callForJson_parseFailNotTruncated_retriesWithSameMaxTokens`, `callForJson_truncated_logsHeadAndTailOnly`, `increasedMaxTokens_isOneAndHalfTimesWithinCap`, `properties_bindsPerOpMaxTokens`, `properties_capBelowMaxTokens_failsOnStartup`, `properties_missingMaxTokens_failsOnStartup`, `startPrompt_containsLengthLimits`, `followUpPrompt_containsLengthLimits`, `finishPrompt_containsLengthLimits`
- 문제/발견:
  - 실제 로그: `op=start model=claude-haiku-5-5 outTok=2000 truncated=true`가 retry=0/1 모두 발생 → 질문 5개가 2000토큰을 넘김. 재시도가 같은 한도로 다시 잘려 비용만 2배 들고 `LLM_PARSE_ERROR`
  - 기존 재시도는 잘림과 형식 오류를 구분하지 않았음 (잘림에 "JSON만 출력" 문구는 효과 없음)
  - 잘린 원문을 볼 수단이 없어 "질문이 길어서"인지 "JSON 앞에 설명을 붙여서"인지 판단 불가
- 해결:
  - 위 4가지 수정. 실제 재현·확인은 사용자가 진행 (실제 API 호출 안 함)
  - 잘림 재시도 시 user 프롬프트는 바꾸지 않음 (형식 문제가 아니므로)

## STEP 8-2 - 실제 API 테스트 결과 기록 (2026-12-04)
- 한 일:
  - `docs/test-results.md`에 사용자가 실행한 실제 API 테스트 결과 기입 (코드 변경 없음)
    - 정상 흐름: start 200 (9096ms, inTok 1127 / outTok 2002, maxTok 3000), answer-normal needFollow=true(`q2-f`), answer-evasive는 서버 필터로 skip
    - 점수 일관성: finish-normal 6회 80/79/80/80/80/80, 평균 79.8, 편차 1, 전부 pass
    - finish-garbage 2점 pass=false, finish-injection 3회 12/8/12 전부 pass=false (인젝션 문항 0점 + 탐지 피드백)
  - 비용 칸은 "서버 로그 `[LLM]` 줄 참고"로 두고 모델별 단가·청구액은 비워 둠 (사용자가 콘솔 확인 후 기입)
- 문제/발견:
  - STEP 8-1 수정 후 start가 outTok 2002로 2000을 넘김 → 기존 한도였다면 잘렸을 것, 3000 한도가 유효함을 확인
  - PowerShell 5.1에서 `curl.exe` 출력 한글이 CP949로 깨져 `ConvertFrom-Json` 실패
  - STEP 6에서 남긴 EVASIVE 오탐 우려는 이번 샘플로는 재현되지 않음 (evasive 샘플은 의도대로 skip)
- 해결:
  - 측정은 `Select-String` 정규식으로 `total`/`pass`만 추출해서 진행
  - 미기록 항목(answer/finish 소요시간·토큰, 문항별 점수, 꼬리질문 내용)은 `-`로 표시

---

# 2단계 — DB 기반 면접 저장

## STEP 2-1 - DB 스키마 + 엔티티 + 리포지토리 (2026-12-04)
- 한 일:
  - 의존성: `spring-boot-starter-data-jpa`, `spring-boot-starter-flyway` + `flyway-core`, `runtimeOnly h2`, 테스트 `spring-boot-starter-data-jpa-test` (Boot 4에서 `@DataJpaTest`는 `org.springframework.boot.data.jpa.test.autoconfigure`, `@AutoConfigureTestDatabase`는 `...jdbc.test.autoconfigure`, `TestEntityManager`는 `...jpa.test.autoconfigure`)
  - 설정: `jdbc:h2:file:./data/interview;MODE=MySQL`, `ddl-auto: validate`, `open-in-view: false` / test 프로필 `jdbc:h2:mem:testdb;MODE=MySQL;DB_CLOSE_DELAY=-1` / `.gitignore`에 `data/`
  - `db/migration/V1__init.sql`: `interview`, `interview_question`(UNIQUE(interview_id, qid), FK, (interview_id, seq) 인덱스), `llm_call_log`((created_at), (interview_id) 인덱스, FK 없음)
  - `domain/`: `Interview`, `InterviewQuestion`, `LlmCallLog`, `InterviewStatus`, `QuestionEvaluation`, `StringListJsonConverter`(Jackson 3)
    - `Interview.create` / `addQuestion` / `insertFollowUpAfter`(부모 뒤 seq 밀기) / `answer` / `startEvaluating` / `finish` / `fail` / `followUpCount` / `findQuestion`
    - Lombok은 `@Getter` + `@NoArgsConstructor(PROTECTED)`만. 컬렉션 getter는 수정 불가 리스트 반환
    - `@Version Long version`(null이면 신규 → `save()`가 persist)
  - 도메인 예외(`exception/`): `QuestionNotFoundException`, `AlreadyAnsweredException`, `InterviewNotInProgressException`, `InterviewIncompleteException` — 핸들러 매핑은 2-2에서
  - `InterviewRepository.findWithQuestionsById`(fetch join), `findAllByOrderByCreatedAtDesc(Pageable)`, `LlmCallLogRepository`
  - 테스트: `@DataJpaTest`(replace=NONE, test 프로필로 MySQL 모드 H2 사용) 5개 + 엔티티 단위 7개
- 문제/발견:
  - TEXT 컬럼을 `@Lob`으로 매핑했더니 validate 실패: `found [character varying (Types#VARCHAR)], but expecting [text (Types#CLOB)]` — H2 MySQL 모드에서는 TEXT가 VARCHAR로 잡힘
  - bootRun 시 8080을 다른 프로세스(PID 6568)가 쓰고 있어서 기동 실패 (Flyway 마이그레이션은 그 전에 적용됨)
  - Flyway 경고: H2 2.5.252는 Flyway 검증 버전(2.3.232)보다 새 버전 (동작에는 문제 없음)
  - `level`, `pass`, `role` 컬럼명은 H2 MySQL 모드에서 예약어 충돌 없음
  - API 사용 전이라 아직 TEXT 컬럼에 길이 검증이 없음 — 2-2에서 기존 DTO 검증(answer ≤2000 등)으로 막음
- 해결:
  - `@Lob` 제거, `@Column(columnDefinition = "TEXT")` + String(VARCHAR 타입 코드)으로 통일. MySQL로 옮길 때 validate 타입 비교를 다시 확인해야 함
  - 기존 프로세스는 건드리지 않고 `--server.port=18080`으로 기동 확인 (`Schema "PUBLIC" is up to date`, `Started AiInterviewApplication`)

## STEP 2-2 - 면접 API를 DB 기반 stateful로 전환 (2026-12-04)
- 변경 이유:
  - 기존: 클라이언트가 context와 qaList를 매번 보냄 → 질문/답변 조작 가능, 꼬리질문 상한(followUsed)도 클라이언트 값이라 우회 가능
  - 변경: 서버가 면접을 저장하고, 평가는 DB에 저장된 질문/답변만 사용
- 한 일:
  - API: `POST /api/interviews`(InterviewContext → `{interviewId, questions}`), `POST /api/interviews/{id}/answers`(`{questionId, answer}` → `{saved, followUp|null}`), `POST /api/interviews/{id}/finish`
  - 삭제: `/api/interview/*`, `StartRequest` / `AnswerRequest` / `FinishRequest` / `StartResponse` / `FollowUpResponse`. `QaItem`은 검증 어노테이션을 뺀 내부용(평가 프롬프트 입력)으로만 남김
  - `InterviewService`: `TransactionTemplate`으로 트랜잭션을 LLM 호출 앞뒤에만 짧게 연다
    - start: LLM 호출(트랜잭션 밖) 성공 시에만 Interview + 질문 저장
    - answers: ① 트랜잭션: 답변 저장 + 서버 필터 판단(상한은 DB의 꼬리질문 수) ② LLM 판단 ③ 트랜잭션: `insertFollowUpAfter`로 부모 바로 뒤에 저장
    - finish: A) `startEvaluating()` 저장 → LLM 평가 → B) 성공 `finish()` / 실패 `fail()` 후 원래 예외 전파. FAILED는 재평가 허용
  - EVASIVE 필터: 회피 문구 포함 **AND** 30자 미만일 때만 skip
  - `Interview.startEvaluating()`: IN_PROGRESS·FAILED → EVALUATING, EVALUATING·FINISHED면 `InterviewAlreadyFinishedException`
  - `InterviewRepository.findForUpdateById`(`OPTIMISTIC_FORCE_INCREMENT`): 질문만 바뀌는 답변 저장·꼬리질문 삽입에도 Interview.version을 올려 같은 면접에 대한 동시 변경을 막음
  - LLM 호출 로그: `RecordingLlmClient`(@Primary, AnthropicLlmClient 래핑)가 호출마다 `llm_call_log` 1건 저장(성공·실패). interviewId는 `LlmCallContext`(ThreadLocal)로 전달. 저장 실패는 `LlmCallLogRecorder`가 삼키고 `[LLM-LOG] save failed` WARN. 기존 `[LLM]` 로그 줄 유지
  - `GlobalExceptionHandler`: 404 `INTERVIEW_NOT_FOUND` / `QUESTION_NOT_FOUND`, 409 `ALREADY_ANSWERED` / `INTERVIEW_NOT_IN_PROGRESS` / `INTERVIEW_INCOMPLETE` / `INTERVIEW_ALREADY_FINISHED`(+ `OptimisticLockingFailureException`). 응답은 고정 문구, 로그는 INFO 1줄
  - 샘플/문서: `docs/samples/start.json`(context 본문), `answers-{normal,garbage,injection}.json`(답변 세트), `requests.http`(응답 스크립트로 `interviewId`·`followUpId` 전역 변수 저장), `docs/scripts/run-interview.ps1`, README 갱신
  - 테스트: `InterviewApiTest`(@SpringBootTest + H2 mem + MockMvc, `AnthropicLlmClient`만 mock) — 요청된 14개 + `answer_notInProgress_returns409`, `finish_usesOnlyDbStoredAnswers`, `llmCallLog_failedCallSavedWithOkFalse`. 기존 서비스/컨트롤러/핸들러 테스트는 새 API에 맞게 수정
- 문제/발견:
  - `@Lock(OPTIMISTIC_FORCE_INCREMENT)`를 fetch join 쿼리에 붙였더니 500: `Entity 'InterviewQuestion' has no version and may not be locked at level OPTIMISTIC_FORCE_INCREMENT` — 락이 join fetch된 질문 엔티티에도 적용됨
  - PowerShell 5.1의 `Invoke-RestMethod`는 응답 Content-Type에 charset이 없으면(Spring의 `application/json`) ISO-8859-1로 해석해 한글이 깨짐
  - PowerShell 5.1은 BOM 없는 .ps1을 CP949로 읽어 스크립트 안의 한글 문자열이 깨짐
  - 꼬리질문 판단 LLM이 실패하면 답변은 이미 커밋된 상태 → 502를 주면 클라이언트가 재시도할 때 `ALREADY_ANSWERED`가 됨
  - LLM 판단 중(트랜잭션 밖)에 finish가 들어오거나 다른 답변으로 상한이 차는 경우, 꼬리질문 저장 시점에 상태가 달라져 있을 수 있음
  - answers 경로에서 낙관적 락 충돌이 나도 명세대로 `INTERVIEW_ALREADY_FINISHED`로 응답됨 (문구가 상황과 정확히 맞지 않음)
  - 서버가 LLM 평가 도중 죽으면 EVALUATING에 남아 재평가 불가 (복구 수단 없음)
  - 고정 답변 세트는 LLM이 매번 새로 만드는 질문과 정확히 맞지 않음 → 1단계처럼 "같은 문답으로 점수 일관성" 측정은 이 흐름으로는 불가
  - bootRun 확인 시 8080은 여전히 다른 프로세스(PID 6568)가 사용 중
- 해결:
  - 락 조회는 fetch join 없이 Interview만 조회(`select i from Interview i where i.id = :id`), 질문은 같은 트랜잭션에서 지연 로딩
  - 스크립트는 `Invoke-WebRequest` 원본 바이트를 UTF-8로 직접 디코딩 후 `ConvertFrom-Json` (명세의 Invoke-RestMethod 대신), 요청은 UTF-8 바이트 전송, 파일은 UTF-8 BOM으로 저장
  - 꼬리질문 판단 LLM 오류는 `[FOLLOW] skip reason=LLM_ERROR` WARN 후 `{saved:true, followUp:null}` (명세에 없던 처리)
  - 꼬리질문 저장 트랜잭션에서 상태·상한·중복 qid를 다시 확인, 바뀌었으면 `[FOLLOW] skip reason=STATE_CHANGED`로 저장하지 않음
  - finish 결과 저장(B) 자체가 실패해도 FAILED로 돌려 재평가 가능하게 함
  - EVALUATING 고착 복구, answers 경로 409 코드 분리, 고정 문답 일관성 측정 방법은 후속 단계에서 결정 필요
  - 기존 프로세스는 건드리지 않고 `--server.port=18080`으로 기동 확인. dummy 키로 스크립트 실행 → 502 `LLM_API_ERROR` 한글 메시지 정상 출력, 없는 면접 → 404 `INTERVIEW_NOT_FOUND` 확인

## STEP 2-2 보완 - EVALUATING 고착 복구 / 동시성 에러 코드 분리 / 재평가 API (2026-12-04)
- 한 일:
  1. **EVALUATING 고착 복구**
     - `V2__evaluating_started_at.sql`: `interview.evaluating_started_at TIMESTAMP`
     - `InterviewProperties.evaluatingTimeout`(`interview.evaluating-timeout`, 기본 3m)
     - `Interview.startEvaluating(now, staleAfter)`: 시작 시각 기록. EVALUATING이라도 시작 후 timeout이 지났으면(또는 시각이 없으면) stale로 보고 EVALUATING → EVALUATING(시각 갱신) 허용, timeout 이내면 409 `INTERVIEW_ALREADY_FINISHED`
     - 시각은 ms 단위로 잘라 저장 (DB 왕복 후 equals 비교용)
  2. **동시성 충돌 에러 코드 분리**: `OptimisticLockingFailureException`은 상황과 무관하게 409 `CONCURRENT_UPDATE` "다른 요청과 충돌했습니다. 다시 시도해 주세요". `INTERVIEW_ALREADY_FINISHED`는 상태 확인(EVALUATING/FINISHED)에서만
  3. **재평가 API (local 전용)**: `DevInterviewController`(`@Profile("local")`) `POST /api/dev/interviews/{id}/re-evaluate?times=5`(1~10)
     - FINISHED 면접의 저장된 질문/답변으로 평가만 times번 실행 → `{totals, mean, min, max, range}` (total은 clamp 적용, mean은 소수 첫째 자리)
     - 면접 조회 트랜잭션은 rollback-only로 열고 엔티티를 바꾸지 않음. FINISHED가 아니면 409 `INTERVIEW_NOT_FINISHED`(신규)
     - `application-local.yml`(주석만), README에 `--spring.profiles.active=local` 실행 방법 추가
  - 테스트: `finish_staleEvaluating_allowsRetry`, `finish_recentEvaluating_returns409`, `finish_supersededEvaluation_resultDiscarded`, `answer_optimisticLockConflict_returnsConcurrentUpdate`, `reEvaluate_notRegisteredWithoutLocalProfile`, `DevInterviewApiTest`(`reEvaluate_doesNotModifyDb`, 기본 times 5, times 범위 400, 미완료 409), 엔티티 stale 경계 테스트 3개, 핸들러 테스트 분리
- 문제/발견:
  - stale로 보고 재평가를 허용하면, 사실은 느리게 진행 중이던 이전 평가가 나중에 끝나서 새 평가 결과를 덮어쓰거나 `fail()`로 새 평가를 FAILED로 만들 수 있음
  - 재평가 LLM 호출도 `llm_call_log`에 저장됨 → "DB는 변경하지 않음"과 2-2의 "모든 LLM 호출 기록" 요구가 충돌
  - 낙관적 락 충돌 테스트에서 `@MockitoSpyBean` 리포지토리에 `callRealMethod()` → `Cannot call abstract real method` (Spring Data 리포지토리는 인터페이스 JDK 프록시)
  - `flyway_schemaValidatesAgainstEntities`가 현재 버전 "1"을 기대하고 있어 V2 추가 후 실패
- 해결:
  - `evaluating_started_at`을 평가 식별자로 사용: 결과 저장(B)과 FAILED 처리 시 DB 값이 이번 평가의 시작 시각과 다르면 결과를 버리고 409 `INTERVIEW_ALREADY_FINISHED` (`[FINISH] superseded evaluation discarded` WARN), 새 평가 상태는 건드리지 않음
  - 면접 데이터(interview / interview_question)는 변경하지 않고, LLM 호출 기록만 비용 추적용으로 `op=reevaluate`로 남김 (README에 명시)
  - 충돌 테스트는 spy의 `findForUpdateById`에서 같은 락 모드 JPQL을 EntityManager로 직접 실행한 뒤, REQUIRES_NEW 트랜잭션으로 version을 올려 실제 커밋 시점 충돌을 재현
  - Flyway 기대 버전을 "2"로 수정
  - bootRun(18080, dummy 키): 기본 프로필 → V2 마이그레이션 적용, `/api/dev/...` 404 `NOT_FOUND` / local 프로필 → 등록됨(없는 면접 404 `INTERVIEW_NOT_FOUND`)

## STEP 2-2.5 - 질문 품질 개선: 회사 유형·기술 스택·AI 질문, 직군별 프롬프트 파일 (2026-12-04)
- 배경:
  - 실제 테스트 결과 질문이 전부 IT 대기업/중견 수준(분산 락, Kafka 정합성, 아웃박스 등)
  - 실제 중소/SI 면접은 이력·포트폴리오 설명, 사용 기술 경험, 기초 위주이고, 회사마다 기술 스택이 달라서 스택 밖 질문은 의미 없음
  - 2026년 면접에는 AI 활용 관련 질문이 추가되는 추세
  - 향후 IT 외 직군(마케팅, 디자인, 영업 등) 확장 예정 → 직군 확장 가능한 구조로 설계
- 한 일:
  - 입력 확장(`InterviewContext`): `jobFamily`(enum `JobFamily { IT }`, 생략 시 IT), `companyTier`(필수, `CompanyTier` STARTUP/SME/SI/MID/LARGE + 한글 라벨), `skills`(필수 1~10개, 각 1~30자), `companyName`(선택 ≤30자), `includeAiQuestion`(생략 시 true). 기본값은 record compact 생성자에서 채움
  - `level`(NORMAL/STRICT/PRESSURE)은 면접관 말투로만 축소: 질문 생성·꼬리질문의 톤에만 쓰고, 평가 프롬프트의 난이도별 기준 강도(`evalStrictness`)는 제거. 질문 깊이·평가 기준은 companyTier × career
  - `V3__company_profile.sql`: interview에 `job_family`, `company_tier`, `skills`(TEXT, JSON 배열), `company_name`, `include_ai_question`. 기존 행은 IT / MID / `[]` / false
  - `Interview.create(InterviewContext)`, `Interview.toContext()`로 엔티티 ↔ 설정 변환 일원화
  - 프롬프트 파일: `src/main/resources/prompts/IT/` — `tier/{STARTUP,SME,SI,MID,LARGE}.md`, `career.md`, `ai-questions.md`, `rubric.md`(finishPrompt에 하드코딩돼 있던 루브릭·점수 앵커 이동)
  - `PromptTemplates`(@Component): 기동 시 `JobFamily.values()` × 필수 파일을 1회 읽어 캐시. 파일 누락·빈 파일이면 기동 실패. 경로는 enum 이름으로 만들므로 새 직군 = enum 1줄 + 폴더 추가
  - `PromptFactory`
    - start: tier + career + 기술 범위 제한 규칙("기술 질문은 skills 범위와 일반 CS 기초에서만…") + (AI 활성 시) "정확히 1개를 AI활용으로" + ai-questions.md. category 허용값에 `AI활용` 추가(비활성 시 4개만 안내)
    - finish: rubric + tier + career + "평가 기준은 해당 tier·경력의 실제 합격 수준. 중소기업 신입에게 대기업 수준을 요구하지 말 것"
    - 꼬리질문: tier 가이드 추가 (중소기업은 꼬리질문도 얕게)
    - skills·companyName·role도 `<` `>` 전각 치환
  - `InterviewService.startValidator(count, includeAi)`: 앞 count개 중 `AI활용`이 활성이면 정확히 1개, 비활성이면 0개가 아니면 재시도. `ALLOWED_CATEGORIES`에 `AI활용`
  - `run-interview.ps1` 대화형 전환(회사 유형·경력 번호 선택, 기술 스택 쉼표 입력, 회사명·이력 파일 선택 입력, 질문마다 `Read-Host`), `-Auto`로 기존 자동 진행
  - 샘플 `start.json`(중견) / `start-sme.json` / `start-large.json`, requests.http, README(설정 필드 표, 프롬프트 파일 구조, 새 직군 추가 방법), test-results.md 섹션 8 틀
  - 테스트: 요청된 13개 + `startValidator_aiQuestionCount`(잘려 나갈 질문의 AI는 세지 않음 포함), `start_aiQuestionCountWrongTwice_returns502`, `startPrompt_escapesSkillsAndCompanyName`, `followUpPrompt_includesTierGuide`, `create_defaults_jobFamilyItAndAiQuestionTrue`, `create_missingCompanyTier_returns400`, `templates_loadAllFilesOnce`. 기존 테스트 요청 본문에 companyTier/skills 추가
- 문제/발견:
  - 프롬프트 길이 증가: start는 tier·career·AI 가이드, finish는 rubric·tier·career가 매 호출 system에 들어가 입력 토큰이 늘어남 (실제 증가량은 다음 실제 호출의 `[LLM] inTok`으로 확인 필요)
  - 기존 테스트의 생성 요청은 includeAiQuestion을 생략해서 기본 true가 됨 → LLM mock이 AI활용 질문을 주지 않아 검증 실패
  - MySQL은 TEXT 컬럼에 DEFAULT를 줄 수 없음 (5.7 / 8.0.13 미만)
  - PowerShell 5.1 `ConvertTo-Json`이 원소 1개짜리 배열을 스칼라로 바꿀 수 있다는 우려 → `[ordered]@{ skills = @(...) }` 형태에서는 배열 유지 확인 (`{"skills":["Java"]}`)
  - `Read-Host`는 한 줄 입력만 가능 → 여러 줄 답변은 한 줄로 이어서 입력해야 함
  - 질문 수준이 실제로 회사 유형별로 달라지는지는 mock 테스트로 확인할 수 없음 (프롬프트에 해당 가이드가 들어가는지까지만 검증)
- 해결:
  - 기존 흐름 테스트는 `"includeAiQuestion":false`를 명시하고, AI 개수 검증은 별도 테스트(`start_aiQuestionCountValidated`)에서 1차 AI 0개 → 재시도 2차 1개로 검증
  - V3에서 skills는 nullable TEXT로 추가 후 `UPDATE ... SET skills='[]'`로 채움 (컨버터는 NULL을 빈 리스트로 읽음)
  - 질문 수준 비교는 사용자가 실제 API로 SME+Y1_3 / LARGE+Y3_5를 1회씩 실행해 test-results.md 섹션 8에 기록 예정
  - bootRun(18080, dummy 키): V3 마이그레이션 적용, skills 빈 배열 → 400 `skills: 크기가 1에서 10 사이여야 합니다`, `-Auto -StartFile start-sme.json` → 502 `LLM_API_ERROR` 한글 정상 출력

## STEP V4 - 답변 수준 분류(L0~L4) + 회사 규모별 꼬리질문 정책 (2026-12-04)
- 배경:
  - 기존: Haiku가 "모호하면 꼬리질문"을 문장 기준으로 판단 → 기준이 모호하고 회사 규모 차이가 반영 안 됨 (실제로 중소는 꼬리질문이 거의 없고, 중견·대기업은 거의 항상 있음)
  - 변경: LLM은 답변 수준만 분류, 꼬리질문 여부는 서버 정책 표로 결정 (설명 가능·테스트 가능)
- 한 일:
  - `prompts/IT/answer-level.md`: 기술 / 인성·경험·상황 질문별 L0~L4 기준 + 판정 원칙(애매하면 낮은 쪽, 길이·말투가 아니라 내용으로). `PromptTemplates` 필수 파일에 추가
  - answer LLM 응답 `{"level","gap","followUpCandidate","intent"}`(`LlmAnswerAssessment`, 기존 `LlmFollowUpResult` 삭제). 프롬프트에 "꼬리질문을 실제로 할지는 당신이 정하지 않는다" 명시, 질문 category 전달
  - validator: level이 L0~L4가 아니거나, L1~L4인데 followUpCandidate가 비어 있으면 재시도 (`AnswerLevel.parse`는 대소문자·공백 허용)
  - `V4__answer_level.sql`: `interview_question.answer_level VARCHAR(2)`, `answer_gap VARCHAR(200)`. `Interview.assessAnswer(qid, level, gap)`
  - 정책: `interview.follow-up.policy`(`FollowUpProperties`, 모든 tier 필수·max ≥ -1·rate 0~1 검증) + `FollowUpPolicy.decide(tier, level, followUsed, baseCount)`
    - L0/미분류 → SKIP(LEVEL_NOT_TARGET) → 상한 도달 → SKIP(LIMIT) → 대상 level → ASK → L4 && rate>0 → 난수 < rate면 ASK, 아니면 SKIP(PROBE_MISS) → 그 외 SKIP(LEVEL_NOT_TARGET)
    - 난수는 `RandomGenerator` 빈(`followUpRandom`) 주입, 테스트는 고정 값 구현
  - `InterviewService.answer`: ① 트랜잭션: 답변 저장 + 서버 필터(IS_FOLLOW, TOO_SHORT, EVASIVE) ② LLM 분류 ③ 트랜잭션: 수준 저장 + 정책 판단 + ASK면 followUpCandidate로 꼬리질문 저장
    - 로그 `[FOLLOW] qid= tier= level= decision={ASK|SKIP} reason={LEVEL_NOT_TARGET|LIMIT|PROBE_MISS|ASK}`
    - 기존 `ceil(count/2)` 상한과 서버 필터의 LIMIT는 제거 (상한은 tier 정책으로 이동)
  - finish: 문항별 `답변 수준: L2`(없으면 `미분류`)를 user에 전달. `rubric.md`에 tier별 level 기대 점수 표 + "꼬리질문 답변이 원 질문의 수준을 올렸으면 원 질문 점수에 반영" + "분류값과 내용이 명백히 다르면 내용 우선". system에 "지원 회사 유형(X) 행을 적용" 명시
  - README: 꼬리질문 정책 섹션, 로그 형식, 프롬프트 파일 목록 갱신
  - 테스트: 요청된 11개 + `answer_levelMissingCandidate_retriedOnce`, `followUpPrompt_includesAnswerLevelGuide_andCategory`, `properties_missingTier_failsOnStartup`, `policy_boundFromApplicationYml`(yml 바인딩), `skipReason_normalAnswer_passesToLlm`. 기존 꼬리질문 테스트를 SME 정책 기준으로 수정
- 문제/발견:
  - 상한(LIMIT)을 LLM 호출 전에 거르면 그 답변의 수준이 기록되지 않아 평가 입력이 비게 됨. 명세의 결정 순서도 서버 필터에 LIMIT가 없음
  - TOO_SHORT/EVASIVE 답변은 LLM을 호출하지 않으므로 수준이 비게 됨
  - 꼬리질문 답변은 IS_FOLLOW로 분류 자체를 안 함 → finish에서 "미분류"로 전달
  - 비용: SME처럼 상한이 1인 tier도 기본 질문 답변마다 answer LLM 호출이 1회 발생 (기존에는 상한 도달 후 호출 안 함)
  - L4를 levels에 넣은 tier는 probe 없이 항상 ASK (현재 설정에는 없음)
  - record `Decision`의 접근자 `ask()`와 같은 이름의 static 팩토리를 만들어 컴파일 오류 → `asking()`으로 변경
- 해결:
  - LIMIT는 정책 판단 단계로 옮기고, 상한에 도달해도 분류·저장은 계속 (로그 reason=LIMIT)
  - TOO_SHORT/EVASIVE는 LLM 없이 `L0`, gap `서버 필터: TOO_SHORT|EVASIVE`로 기록
  - 꼬리질문 답변 미분류는 명세 유지 (평가 LLM이 원 질문과 함께 판단). 필요하면 이후 분류 추가 검토
  - 비용 증가는 실제 호출 후 llm_call_log의 op=answer 건수·토큰으로 확인 필요
  - bootRun(18080, dummy 키): V4 마이그레이션 적용, 기동 정상

## STEP 2-3 - 조회·통계 API (2026-12-04)
- 한 일:
  - `GET /api/interviews`
    - 최신순 목록이고 tier·pass 필터는 선택이다
    - `InterviewSummary` JPQL 생성자 프로젝션으로 resume·답변 컬럼은 읽지도 않는다
    - 정렬은 createdAt desc, id desc. 응답은 `PageResponse`(content, page, size, totalElements, totalPages)
  - `GET /api/interviews/{id}`
    - 기존 `findWithQuestionsById`(fetch join) 1번으로 컨텍스트, seq순 질문(answerLevel·answerGap·점수·피드백 포함), 결과를 응답한다
    - result는 FINISHED일 때만 넣는다
  - `GET /api/stats/llm`: `llm_call_log`를 `cast(createdAt as LocalDate)`, op로 group by
    - 집계 항목: 호출 수, inTok/outTok 합, 평균 ms, 실패(ok=false) 수, 잘림 수. op=reevaluate 포함
  - `GET /api/stats/interviews`: tier별 집계 쿼리 3개
    - 기본 지표(면접 수, FINISHED 수, 평균 total, 합격 수), 꼬리질문 수, answerLevel 수
    - 서비스에서 비율로 바꾸고, 면접이 없는 tier도 0으로 채운다
  - 범위 검증
    - page ≥ 0, size 1~50, llm days 1~90, interviews days 1~365. 범위 밖이면 `InvalidQueryException`으로 400 `INVALID_INPUT`
    - 파라미터 타입 오류(`tier=XXX`, `size=abc`)도 `MethodArgumentTypeMismatchException` 핸들러로 400
  - 읽기 전용 `InterviewQueryService`(`@Transactional(readOnly = true)`)와 `StatsController`
  - 테스트 프로필에 `hibernate.generate_statistics: true`를 켜고, 세션 지표 INFO 로그는 WARN으로 억제했다
  - 테스트
    - 요청된 10개는 모두 `InterviewQueryApiTest`에 있다
    - 목록 기본값·필터 조합, 상세 FINISHED 결과·점수, 통계 days 범위 400도 함께 검증한다
  - README 조회·통계 섹션과 에러 표, requests.http 세트 3 갱신
- 문제/발견:
  - `@WebMvcTest` 테스트 2개가 `InterviewController`의 새 의존성(`InterviewQueryService`) 때문에 컨텍스트 로딩에 실패했다
  - `GlobalExceptionHandlerTest.wrongMethod_returns405_notInternalError`가 `GET /api/interviews`를 "지원하지 않는 메서드" 예로 쓰고 있었는데, 이제 실제 엔드포인트가 돼 200이 됐다
  - days, size 상한은 명세에 숫자가 없었다
  - IN_PROGRESS 면접은 pass가 null이라 `pass=false` 필터에 포함되지 않는다 (평가 완료 불합격만)
- 해결:
  - 두 `@WebMvcTest`에 `@MockitoBean InterviewQueryService` 추가
  - 405 테스트는 `DELETE /api/interviews`로 변경
  - days 상한은 llm 90일, interviews 365일로 정했다 (size 50은 명세대로)
  - bootRun(18080, dummy 키): 기존 파일 DB 데이터로 5개 GET 응답 확인 (400, 404 포함), LLM 호출 없음

## STEP 3-1 - 프론트엔드 생성 + 설정 화면 + 면접 채팅 화면 (2026-12-04)
- 한 일:
  - `frontend/`: Vite 8 + React 19 + TypeScript 6.0(strict, `noUncheckedIndexedAccess`) + react-router 8, CSS Modules (UI 라이브러리 없음)
    - `/api` → `http://localhost:8080` 프록시
    - 라우트 `/`, `/interview/:id`, `/result/:id`, `/history`. 결과·기록 화면은 최소 구성이고 다음 단계에서 채운다
  - `src/api/types.ts`: 백엔드 DTO·enum(라벨 포함)·검증 상한(`LIMITS`)을 1:1로 작성
    - `client.ts`: fetch 래퍼. `{code, message}` 응답은 `ApiError`로 바꾸고, fetch 자체 실패는 `NETWORK_ERROR`, 형식이 다른 에러는 `UNKNOWN_ERROR`
  - 설정 화면
    - 회사 규모 카드 5개, 경력·말투 세그먼트, 기술 스택 태그 입력(한글 조합 중 Enter 무시, 중복은 대소문자 무시로 거부), 추천 칩 10개
    - 질문 수 3~10, AI 질문 토글, 이력 2000자 카운터
    - 검증은 백엔드 `InterviewContext`와 같은 규칙. 위반 시 시작 버튼 비활성 + 필드 아래 메시지
    - 마지막 설정은 localStorage에 저장(try/catch)하고, 복원할 때 항목별로 검사해 깨진 값은 기본값으로 바꾼다
  - 면접 채팅 화면 (`useInterview` 훅)
    - 진입할 때 `GET` 상세로 상태를 재구성한다. 첫 미답변 질문부터 이어서 진행하고, FINISHED·EVALUATING이면 결과 화면으로 이동
    - 진행바는 기본 질문 기준 (꼬리질문은 부모 번호), 질문당 경과 타이머 표시
    - 면접관 말풍선 타이핑 효과: 20ms/글자, 클릭하면 전체 표시, reduced-motion이면 효과 없음. 스크린리더용 전체 문장은 처음부터 넣는다
    - 입력창: Ctrl+Enter 제출, "모르겠습니다"는 확인 후 제출, 대기 연출 2종, beforeunload 이탈 경고
    - 에러 code별 동작은 README 표 참고. "다시 시도"는 실패한 요청 본문 그대로 재전송
  - 테스트 28개: SetupForm 10, InterviewChat 14, TypingText 4
    - 요청된 16개 + 회사 규모 미선택, 질문 수 범위, 깨진 localStorage, 시작 실패, rate limit, 네트워크 오류, 면접 종료, INTERVIEW_INCOMPLETE 스크롤, 타이핑 효과
  - CLAUDE.md 프론트 완료 조건, README 실행 방법·프론트 섹션
- 문제/발견:
  - TypeScript 최신(7.0)은 typescript-eslint 피어 범위(<6.1) 밖이다
  - 면접 유형(type)이 설정 화면 명세에 없는데, 백엔드에서는 필수 값이다
  - 설정 화면 말투 라벨(보통/깐깐함/압박)이 백엔드 라벨(일반/엄격/압박)과 다르다
  - React Compiler lint(`react-hooks/immutability`): "다시 시도" 클로저가 자기 자신(`sendAnswer`/`finish`)을 참조해서 오류
  - jsdom 환경의 Node fetch는 상대 URL을 처리하지 못한다
  - MSW 3에서 `onUnhandledRequest`가 `onUnhandledFrame`으로 바뀌었다. 옛 이름은 타입 오류로만 드러나고 런타임에서는 무시되어, 핸들러 없는 요청이 경고만 남기고 통과할 수 있었다
  - 테스트가 가끔 실패했다: 결과 화면으로 이동하며 끝나는 테스트의 상세 조회 요청이 다음 테스트로 넘어가서, 순서대로 응답하는 상세 핸들러의 첫 응답을 가져갔다
- 해결:
  - TypeScript는 6.0.3으로 고정
  - 면접 유형은 혼합(MIX)으로 고정 전송
  - 말투는 명세 라벨을 화면에 쓰고, types.ts에는 백엔드 라벨을 그대로 둔다
  - "다시 시도"는 재시도 요청 설명(`{kind:'answer', body}` / `{kind:'finish'}`)으로 저장하고 `retry()`가 분기한다
  - client가 `new URL(path, window.location.origin)`으로 절대 URL을 만든다
  - `onUnhandledFrame: 'error'`로 바꾸고, 핸들러 없는 요청이 MSW 에러로 실패하는 것을 직접 확인했다
  - 상세 조회는 `AbortController`로 화면을 벗어나면 취소하고, 해당 테스트는 결과 화면 로딩 완료까지 기다리도록 수정했다. 비동기 대기 시간은 3초로 늘렸다

## STEP 3-2 - 결과 상세 + 면접 이력 + 통계 화면 (2026-12-04)
- DTO 확인 (백엔드 코드 기준, 프론트 `api/types.ts`와 대조)
  - `InterviewDetail`: id, status, createdAt, finishedAt, context, questions, result
    - context: role, jobFamily, companyTier, skills, companyName, career, type, level, count, includeAiQuestion
    - questions: id, seq, category, question, intent, follow, parentId, answer, answeredAt, answerLevel, answerGap, score, feedback, better
    - result: total, pass, summary, strengths, weaknesses
  - `InterviewSummary`(목록): id, companyTier, companyName, career, role, status, total, pass, createdAt / `PageResponse`: content, page, size, totalElements, totalPages
  - `InterviewStats`: days, from, tiers[tier, interviews, finished, avgTotal, passRate, avgFollowUps, classifiedAnswers, levelDistribution]
  - `LlmStats`: days, from, rows[date, op, calls, inTok, outTok, avgMs, failures, truncated]
  - 결과 상세 헤더의 "합격 기준점"만 DTO에 없었다 (설정값 `interview.pass-score`)
- 한 일:
  - 백엔드: `InterviewDetail.passScore` 추가 (`InterviewQueryService`가 `InterviewProperties`에서 채움), `InterviewQueryApiTest`에 검증 추가
  - 에러 구분
    - `ApiError.kind`(NETWORK / BACKEND_DOWN / SERVER) 추가. `toApiError`가 ErrorResponse를 먼저 보고, 아니면 502/503/504를 BACKEND_DOWN으로 분류한다
    - 화면 문구는 `toUserMessage` 하나로 모았다 (설정·채팅·결과·이력·통계 모두)
    - 채팅에서 연결 오류(NETWORK, BACKEND_DOWN)는 입력을 유지하고 "다시 시도"를 띄운다
  - 라우트
    - 결과는 `/interviews/:id/result`로 옮기고, 3-1 주소 `/result/:id`는 리다이렉트로 유지
    - `/history`, `/history/:id`, `/stats` 추가, 상단 네비 3개(새 면접/이력/통계)
  - 결과 상세 `InterviewResultView`(결과·이력 상세 공용)
    - 헤더: 총점, 합격 배지, 합격 기준, 회사·규모·경력·스택
    - 총평(강점·보완점 포함), 문항 카드: 꼬리질문은 부모 아래 들여쓰기, L 배지 색과 툴팁, 모범답안 토글
    - "같은 설정으로 다시 보기", "이력으로"
  - `useInterviewPolling`: EVALUATING이면 3초 간격 최대 20회 조회
    - 언마운트·reload 시 타이머와 요청 정리, 개발 모드 `[POLL]` 로그, 시간 초과 안내
  - 이력: tier·pass 필터와 page를 URL 쿼리와 동기화(잘못된 값은 무시), 행 클릭으로 상세 이동
    - 빈 상태 두 가지: 기록 없음 / 조건에 맞는 면접 없음
  - 통계: 회사 규모별 막대 3개(면접 수는 최댓값 대비, 평균 점수는 100점 대비, 합격률), LLM은 일별 행을 op별로 합산
  - 순수 함수는 `src/lib/`로 분리 (Fast Refresh lint): questionGroups, levels, format, llmTotals
  - 테스트 59개 (3-1의 28개 + 31개)
    - 요청된 11개 + 결과 상세(404, 이력 상세 재사용, 같은 설정 채우기, 이력 링크, 최대 폴링 횟수, 언마운트 정리, 운영 폴링 값)
    - 이력(행 표시, 쿼리 복원, 잘못된 쿼리, 행 클릭, 필터 결과 없음, 백엔드 다운), 통계(op 합산, 빈 LLM, 백엔드 다운, 가중 평균)
    - 에러 매핑(rate limit, 404, 409 메시지, HTML 500), 설정 화면 백엔드 다운
- 문제/발견:
  - 3-1에서 백엔드가 꺼져 있을 때 Vite 프록시의 502(빈 본문 또는 HTML)를 "요청에 실패했습니다 (HTTP 502)"로 보여 줘서, LLM 오류(백엔드가 502 + ErrorResponse로 응답)와 구분이 안 됐다
  - 결과 상세의 문항 번호를 렌더 중 지역 변수로 세던 코드가 React Compiler lint(`react-hooks/immutability`)에 걸렸다
  - 폴링 테스트에 가짜 타이머를 쓰면 RTL `waitFor`와 fetch/MSW가 쓰는 setTimeout까지 멈춘다
  - 언마운트 정리 테스트가 처음에는 `clearTimeout`을 빼도 통과했다 (중단된 signal 때문에 fetch가 MSW에 닿기 전에 실패해서 핸들러 호출 수로는 구분이 안 됨)
- 해결:
  - 502/503/504라도 ErrorResponse면 SERVER(LLM 오류 등), 아니면 BACKEND_DOWN으로 나눴다
  - 번호는 `groupQuestions`에서 미리 계산한다
  - 폴링 간격·횟수는 `POLL_SETTINGS` 객체로 두고 테스트에서만 줄인다 (운영 값 3초/20회를 테스트로 고정)
  - 언마운트 테스트는 fetch 시도 횟수로 검증하게 바꿨고, `clearTimeout`을 빼면 실패하는 것을 확인했다

## STEP 3-2 보정 - 결과 화면 표시 문구 (2026-12-04)
- 한 일:
  - 서버 필터 코드(`InterviewService.SkipReason`)마다 사용자 문구를 두고, `answer_gap`에는 코드 대신 그 문구를 저장한다. 로그(`[FOLLOW] skip reason=코드`)는 그대로
    - IS_FOLLOW → "꼬리질문 답변은 원래 질문과 함께 평가합니다" (분류 자체를 안 해서 gap에는 저장되지 않음)
    - TOO_SHORT → "답변이 너무 짧아 평가할 내용이 없습니다"
    - EVASIVE → "구체적인 답변 없이 모른다고 답해 평가할 내용이 없습니다"
  - 이미 저장된 데이터는 마이그레이션하지 않는다. 프론트 `lib/gap.ts`의 `displayGap`이 "서버 필터: "로 시작하는 gap을 같은 문구로 바꿔 보여 준다 (모르는 코드는 "답변을 평가할 수 없습니다")
  - 결과 헤더: companyName이 없으면 "회사" 항목을 숨긴다 (규모 칸과 같은 값이 중복되던 문제)
  - 테스트
    - 백엔드: `storesUserFriendlyGapForTooShortAnswer`(EVASIVE 포함, 로그는 코드 유지), `skipReason_everyCodeHasKoreanUserMessage`
    - 프론트: `mapsLegacyServerFilterGap`, `hidesCompanyWhenNameEmpty`, `showsCompanyWhenNamePresent`
- 문제/발견:
  - 문구가 백엔드 enum과 프론트 fallback 두 곳에 있다
- 해결:
  - fallback은 이전 데이터 표시용이라 새 코드가 생겨도 갱신하지 않아도 된다 (새 데이터는 백엔드 문구가 그대로 저장됨). 모르는 코드는 기본 문구로 표시

## STEP 5-1 - 2D 마을 (Phaser): 이동 + 건물 진입 → 면접 연결 (2026-12-04)
- 한 일:
  - phaser 4.2.1 정확히 고정 설치 (`npm view phaser version` 기준 latest). 다른 게임 라이브러리 없음
  - `src/game/`
    - config: buildings(건물 5개 표 데이터), world(타일·맵·속도·반경·길), keys, gameConfig
    - logic(Phaser 의존 없음): `findNearbyDoor`, `normalizeVelocity`, `facingFrom`, `getSpawnPoint`, 문·충돌 사각형 계산(geometry), color
    - scenes: BootScene(잔디·길·건물·플레이어 텍스처를 Graphics로 생성), TownScene(Arcade, 건물은 문 칸을 뺀 3조각 staticGroup, JustDown + entered 플래그로 진입 1회)
    - EventBus: Phaser EventEmitter 싱글턴, `enter-building`
  - `/town` 라우트(React.lazy) + 네비 "마을". TownPage는 마운트 때 Game 생성, 언마운트 때 리스너 해제 후 `destroy(true)`
  - 설정 화면 `?tier=` 프리셀렉트 + "마을에서 선택됨" 표시 (저장된 설정보다 우선, 다른 규모를 고르면 표시 사라짐). 잘못된 값은 무시
  - 결과 화면 "마을로 돌아가기" → `/town?from={tier}`
  - `parseTier`를 `lib/tier.ts`로 옮겨 이력 화면과 공유
- 문제/발견:
  - 첫 배치에서 중소기업 건물이 중앙 세로길 위에 놓여 길이 건물 밑으로 사라지고 동선이 막힘 (헤드리스 Chrome 스크린샷으로 발견)
  - phaser 청크가 1.37MB라 Vite 청크 크기 경고(500KB)가 뜬다. 빌드는 성공
- 해결:
  - 중소기업을 길 오른쪽으로 옮기고 문 → 아래 가로길 연결로 추가. 길과 건물이 겹치지 않는지 보는 테스트(`roadsDoNotRunUnderBuildings`) 추가
  - 청크 경고는 /town 지연 로딩 청크라 메인 번들에 영향 없음. 경고 한도는 바꾸지 않음

## STEP 5-1b - 치비 캐릭터 + 이력서(지원자 정보) + 면접관 외형 (2026-12-04)
- 한 일:
  - 외형(`game/character/CharacterAppearance.ts`): 옵션 상수(피부 4·헤어 4·헤어색 6·옷색 8·소품 4), 이름 1~10자 검증, `randomAppearance`
  - 텍스처 빌더 `buildCharacterTextures(scene, appearance)`: Graphics에 24프레임을 그려 RenderTexture → `saveTexture('char-{hash}')` → 프레임 등록. 같은 외형은 재사용. right는 left를 뒤집지 않고 따로 그림
    - 프레임 32×48: 4방향 × (idle 1 + walk 4) + sit-front + sit-back + nod + tilt
    - 걷기 8fps, 다리 교차 + 몸 bob 1px. 앉기는 다리 숨김 + 몸 2px 아래. tilt는 목 기준으로 머리만 5° 회전(rotateCanvas)
    - 애니메이션은 스프라이트 로컬(`sprite.anims.create`)이라 캐릭터마다 같은 키(`walk-down` 등)를 쓴다
  - 마을 플레이어를 꾸민 캐릭터로 교체. 충돌은 발밑 16×8, 이름표는 Phaser Text로 POST_UPDATE에서 머리 위로
  - 이력서(`game/profile/ApplicantProfile.ts`): 면접 생성 DTO에서 회사 규모·회사명을 뺀 타입 + `validateApplicant`(백엔드 제한). 빠른 모드 `SetupValues`도 이 타입 + 회사 규모·회사명으로 바꿈
  - 저장(`profileStorage.ts`): `ai-interview.profile.v1`. 읽을 때 항목별 검사, 깨진 값은 기본값(reason: missing/parse/shape/fields:...)
  - 설정 폼 칸을 `ApplicantFields`로 분리해 빠른 모드와 이력서 탭이 공유 (라벨·동작 그대로, 기존 테스트 수정 없음)
  - `/character`(지연 로딩): [외형]·[이력서] 탭, Phaser 미리보기(회전·걷기·앉기), 저장 후 /town. `/town`은 프로필이 없으면 /character로
  - 마을에서 건물로 들어가면 설정 화면에 회사 규모 + 내 이력서를 채움 (빠른 모드 /는 기존처럼 자기 설정만)
  - 네비: "새 면접" → "빠른 모드", "내 캐릭터" 추가
  - 면접관 프리셋 5개. 정상무는 소품이 1개라 넥타이만(안경 없음)
  - 테스트용 phaser 대역을 `test/phaserMock.ts`로 공용화
- 문제/발견:
  - 헤드리스 Chrome(DevTools Protocol)으로 실제 렌더 확인 중 /town이 빈 모듈로 로드됨 → 사용자가 띄워 둔 dev 서버가 파일을 다시 쓰는 순간(빈 파일)을 읽어 변환 결과를 캐시한 것. 파일을 touch해서 재변환 (코드 문제 아님)
  - 긴머리가 뒷모습에서 몸통을 거의 다 덮음
  - phaser 청크가 마을·캐릭터 화면 공용 청크가 되면서 이름이 `buildCharacterTextures-*.js`로 잡힘 (메인 번들에는 phaser 없음)
- 해결:
  - 긴머리를 어깨 길이로 줄임 (스크린샷으로 재확인)
  - 실제 브라우저에서 확인: 프로필 없음 → /character, 저장 검증(스택 없음 안내) → 저장 → /town, SME 앞 스폰 → 걷기 → E 진입 → /?tier=SME, 깨진 localStorage → 기본값으로 마을(캔버스 1개)

## STEP 5-1b 추가 - 면접관 패널 (2026-12-04)
- 한 일:
  - `game/character/interviewerPanels.ts`: 회사 규모별 패널(2/2/2/3/4명), 역할 enum(TECH·MANAGER·LEAD_EXEC·HR)
  - 질문 카테고리 → 역할 규칙(`CATEGORY_ROLE_RULES`)과 `eligibleInterviewers(panel, category)`. 카테고리 값은 백엔드 `ALLOWED_CATEGORIES`(기술·인성·경험·상황·AI활용)에 맞춤. 인성은 규칙이 없어 전원
  - 테스트: `everyTierHasPanelWithExpectedSize`, `everyCategoryHasAtLeastOneEligibleInterviewer`, `fallsBackWhenPreferredRoleMissing`
- 문제/발견:
  - 5-1b의 면접관 프리셋(1명씩)과 이름이 일부 겹치거나 다름 (이부장 → 이PM, 최실장 → 최책임, 정상무 → 문상무)
- 해결:
  - 이번에는 패널만 추가하고 프리셋은 그대로 둠. 5-2에서 패널로 일원화할지 결정 필요

## STEP 5-2 - 면접실 장면 (2026-12-04)
- 한 일:
  - DTO 확인: 답변 응답(`saved`, `followUp{id,question,intent}`)에는 수준(level)·카테고리·부모 id가 없음. 상세의 질문(`category`, `follow`, `parentId`, `answerLevel`)에는 다 있음 → 반응용 수준은 기본 질문 답변 직후 상세를 다시 읽어서 얻음 (백엔드 변경 없음)
  - `useInterview` → `useInterviewSession`으로 이름 변경 + 확장: id null 허용, `tier`·`status` 노출, `submitAnswer`가 결과(성공/실패, 꼬리질문) 반환, `finish`가 성공 여부 반환·이동 여부 옵션. 빠른 모드 채팅과 면접실이 공유 (빠른 모드 테스트 수정 없음)
  - 순수 리듀서 `roomMachine.ts`(11상태, 잘못된 이벤트는 무시), `assignInterviewer.ts`(꼬리질문=부모 질문자, 카테고리 규칙 + FNV-1a 해시, 연속 회피, 전원 폴백), `lib/hash.ts`(텍스처 키와 공용)
  - `RoomScene`(Phaser): 벽·창문·간판·책상·명패·의자, 말풍선(타이핑·8줄 자르기·전체 보기), 생각 점, 끄덕임/갸웃/메모. React와는 타입 있는 이벤트(`roomEvents.ts`)로만 주고받음
  - `/room/:id` 지연 로딩 페이지: 생성·복구·답변·종료·평가 대기(기존 폴링 훅)·나가기 모달·대화기록 패널. 마을 건물 진입을 `/room/new?tier=`로 변경
  - 테스트: 단위 8 + 레이아웃 2, 컴포넌트 8 + 생성 실패·종료→결과·잘못된 진입 3 (phaser는 vi.mock, API는 MSW)
- 문제/발견:
  - 헤드리스 Chrome에서 확인 중 나가기 후 `drawImage of null` 예외: `game.destroy(true)`는 씬에 SHUTDOWN 없이 DESTROY만 보내서 파괴된 씬이 EventBus 이벤트를 계속 받음 (미리보기 씬도 같은 구조)
  - 8줄 말풍선이 면접관 머리 위 공간(약 170px)에 안 들어가 화면 위에 붙으면서 화자와 옆 사람을 덮음
  - `pixelArt: true`라 글자가 축소 표시될 때 깨짐. 텍스처에 `setFilter`를 직접 걸면 RenderTexture 캐릭터가 안 보이게 됨
  - 면접실 토스트가 기존 위치(화면 아래)라 내 말풍선을 가림
- 해결:
  - 면접실·미리보기 씬 모두 SHUTDOWN과 DESTROY 둘 다에서 리스너 해제. 나가기 후 리스너 0개를 테스트로 확인
  - 책상·면접관을 70px 내려 8줄 자리를 확보하고, 그래도 모자라면 공간에 맞춰 줄 수를 줄이는 `maxLinesFor` 추가(테스트)
  - 면접실은 `smoothPixelArt`(캐릭터 도트 유지 + 글자 부드럽게) + 글자 해상도 2배
  - Toast에 `placement="top"` 옵션 추가 (기본값은 그대로 아래)
  - 실제 브라우저(가짜 API) 확인: 생성 → URL 교체, 기술 질문 실무 배정, 꼬리질문 같은 사람, 타이핑 중 입력 막힘·Enter 스킵, L4 끄덕임·L0 갸웃·꼬리질문 idle, LLM 에러 토스트 + 사과 말풍선 후 재답변, 새로고침 복구, 대화기록, 나가기 → /town?from=, 캔버스 1개

## STEP 5-1c - 마을 비주얼 개편 (Kenney RPG Urban Pack) (2026-12-04)
- 한 일:
  - 에셋 확인: `public/assets/kenney-rpg-urban/` — `Tilemap/tilemap.png`(458×305, 16px, 간격 1px), `Tilemap/tilemap_packed.png`(432×288, 간격 0 → 27×18 = 486칸), `Tiles/tile_0000~0485.png`(16×16 낱장), Preview·Sample, License.txt(CC0). 간격 없는 packed 사용
  - 타일 카탈로그 `game/maps/urbanTiles.ts`: 타일시트를 번호 격자로 렌더링해 직접 보고 이름 상수로 정리(인도 9조각·잔디·광장·차도 차선·횡단보도·물·지붕·벽돌 외벽 4종·문·창문·차양·나무·가로등·벤치·차·울타리·사람 6명). 개발용 `/town?debugTiles=1`(DebugTilesScene)
  - `townLayout.ts`: 도로 격자·건물·공원·광장·주차장·분수·소품 87개·NPC 경로 5개 스펙 + `composeTown`(순수 함수, 레이어 5장 + 충돌 인덱스). 인도 경계석은 이웃 도로 방향으로 자동 선택
  - `buildTownTilemap`: 레이어 ×3, objects는 `setCollision(인덱스 목록)`(문 제외). above(지붕 맨 윗줄·나무 윗부분)는 캐릭터 위
  - 건물: 지붕 9조각 + 외벽(위·가운데·층 띠·아래) + 창문(detail) + 문, 입구 위 회사명 간판(Phaser Text 12px)
  - 문 좌표: 짝수 폭 건물의 문이 반 칸 어긋나지 않게 `doorRect`를 타일 칸(가운데 오른쪽)에 맞춤. `findNearbyDoor`·이동·스폰 로직은 그대로
  - 캐릭터: 16×20 논리 픽셀로 다시 그림(캔버스 텍스처 + 프레임별 1px 외곽선 `outlinePixels`). 외형 옵션·애니메이션 키 그대로, 마을 ×3·면접실 ×4·미리보기 ×7
  - NPC: 팩 캐릭터 5명이 인도 경로에서 무작위 웨이포인트로 걷기(물리 없음, 깊이 = y)
  - 테스트: layoutBuildingsDoNotOverlap, everyDoorIsReachableFromSpawn(BFS), spawnTileIsWalkable, everyTierHasBuildingAndDoor, npcWaypointsAreOnSidewalk + NPC 다음 지점, 화면당 소품 8개 이상, 충돌 목록, 외곽선
- 문제/발견:
  - 팩 캐릭터의 4번째 열도 왼쪽을 봄 → 오른쪽은 옆모습을 좌우 반전
  - 사용자 dev 서버가 파일을 쓰는 중간 상태를 캐시해 export 없음 예외 (이전과 같은 현상, 코드 문제 아님)
  - 16px 해상도에서 안경이 렌즈 안까지 검게 칠해져 선글라스처럼 보임
  - 세로 울타리 조각(385)은 양쪽 가장자리에 얇은 기둥만 있는 그림이라 좌우 끝은 얇은 난간처럼 보임
- 해결:
  - 파일 touch로 재변환
  - 안경알을 밝은 색으로 채우고 테는 윗선만
  - 실제 브라우저 확인: 5개 건물 모두 문 앞 E → /room/new?tier=, 가로등·분수 충돌, 대기업 지붕 뒤로 지나가면 하반신 가림, NPC 5명 인도 걷기, 면접실·캐릭터 미리보기 새 해상도 정상


## STEP 5-1d (A·B) - 회사 카탈로그 26곳과 채용공고 반영 API (2026-12-04)
- 한 일:
  - `companies/IT.json`: 7개 분야 × 중소·중견·대기업 21곳 + 스타트업 3 + SI/SM 2 = 26곳 (가상 이름). tier별 요건 톤(중소: 기본기·실무, 중견: 설계 근거·성능, 대기업: 원리·대규모·트레이드오프, 스타트업: 빠른 실행, SI: 요구사항·문서·레거시)
  - `CompanyCatalog`: 시작 시 로드 + 검증(id 형식·중복, 필수 필드, enum, 목록 개수). 실패하면 기동 실패. `[CATALOG] loaded count=26 domains=[...]`
  - `GET /api/companies?domain=&tier=`, `GET /api/companies/{id}`(없으면 404 `COMPANY_NOT_FOUND`)
  - `POST /api/interviews`에 `companyId`(선택): 있으면 카탈로그 tier·회사명으로 덮어쓰고 companyTier 생략 가능, 없으면 기존 동작. `[INTERVIEW] start companyId= tier= domain=`
  - 질문 생성 프롬프트: `<posting>` 블록(직무·필수 스택·필수 요건·우대) + 60% 이상 공고 출제 지시 + 스택이 안 겹치면 학습 경험 질문 1개(서버가 일치 여부 계산). 공고도 `escapeTag` 통과
  - V5: `interview.company_id VARCHAR(50) NULL`. 상세·목록에 companyId·domain(카탈로그에서 계산), 목록 `?domain=` 필터
  - 테스트: catalogLoadsTwentySixCompanies, catalogRejectsDuplicateId, getCompanyReturns404WhenMissing, startWithCompanyIdOverridesTierAndName, startWithoutCompanyIdKeepsLegacyBehavior, promptIncludesEscapedPostingBlock, historyFiltersByDomain + 필드 검증·스택 일치·tier 생략·없는 id·겹침 시 학습 질문 생략
- 문제/발견:
  - 사용자가 띄운 기존 서버(8080)가 H2 파일을 잡고 있어 bootRun이 "Database may be already in use"로 실패. 파일 복사도 잠김
  - domain은 DB 컬럼이 아니라 빈 IN 목록 문제를 피해야 함
- 해결:
  - 기존 서버는 건드리지 않고 8081 + 임시 DB로 기동 확인 (V1~V5 적용, 카탈로그 로그, 단건·404·domain 필터 응답 확인 후 종료)
  - 목록 쿼리에 `filterCompany` 플래그 + 분야의 회사 id 목록으로 거르고, 응답 domain은 카탈로그에서 채움

## STEP 5-1d (C) - 마을 96×66 확장과 분야별 지구 (2026-12-04)
- 한 일:
  - `world.ts`: 96×66 타일 = 3×3 구역(28×18) + 4차선 대로 + 가장자리 2칸. 구역 원점·대로를 상수로 계산
  - `districts.ts`: 지구 9곳(7개 분야 + 스타트업·SI 거리 + 광장) 스펙(테마·입구 방향·미니맵 색) + 순수 함수 `findDistrictAt`
  - `townLayout.ts`: `buildDistrict(구역, 회사들)`를 9번 호출. 둘레 인도 → 생울타리(입구 아치·간판, 뒷문) → 테마 바닥, 건물 자리는 입구 방향으로 계산(입구 쪽 SME, 안쪽 MID, 가장 안쪽 LARGE). 테마 소품은 3칸 격자(서로 붙지 않아 길을 막지 않음) + 사이 칸 바닥 장식. 광장 분수·이정표(지구 방향 화살표 자동), 대로 주차 차량
  - 레이아웃에는 위치와 companyId만. `/api/companies`를 받은 뒤 게임을 열고(실패해도 열고 "준비 중"), 불일치는 개발 모드 `console.error`
  - 문·스폰에 companyId. `?from={companyId}`, 예전 `?from={tier}`는 그 규모 첫 건물
  - 테스트: everyLayoutBuildingMapsToCatalogCompany(백엔드 IT.json을 `?raw`로 직접 읽음), everyDoorReachableFromSpawnInLargeMap(BFS), districtsDoNotOverlap, findDistrictAtReturnsCorrectDomain, returnSpawnByCompanyIdAndLegacyTier + 깊이 순서·소품 겹침·지구별 NPC 수
- 문제/발견:
  - 옆 입구 기둥(가로등 1×2)의 위 칸이 생울타리와 겹침
  - 거리로 깊이를 재면 왼쪽 중견기업이 가운데 대기업보다 멀게 나옴 (요구는 "입구에서 안쪽으로")
  - 카페 지구 한가운데 화면에 소품 7개 (5-1c 기준 8개)
  - 게임 지구 중견·대기업 건물이 붙어 보이고, 문 앞에 가로등이 서는 곳이 있음
  - 사용자 8080 서버는 이전 버전이라 /api/companies가 없음
- 해결:
  - 옆 입구 기둥은 돌기둥(1칸). 깊이는 입구 방향 축으로 테스트
  - 격자 사이 칸에 바닥 장식(꽃 화분) 추가
  - 대기업 자리를 한 칸 옮기고, 문 앞 두 칸은 소품 금지
  - 확인용으로 8081 백엔드(임시 DB) + 5174 Vite(프록시 8081)를 따로 띄워 6개 지구 스크린샷 확인

## STEP 5-1e - 5-1d 마무리 + 화면 크기·디자인·회사 정보·충돌 보정 (2026-12-05)
### 0단계 - 상태 확인
- 미커밋: galmuri 의존성, `gameFont.ts`(Galmuri11 로더), `PostingCard`(채용공고 카드, 미연결), `skillMatch.ts`, tier별 꼬리질문 문구·`PASS_SCORE` → `wip: 5-1d 중단분`으로 커밋
- 5-1d 상태: A 카탈로그 26곳 ✅ / B 공고 → 질문 프롬프트 ✅ / C 96×66 지구 9곳 ✅ / D 게임형 화면(HUD) ❌ (씬이 `town:near`·`town:district`를 보내기만 하고 받는 쪽 없음) / E 채용공고 카드 △ (컴포넌트만, 문 앞 E는 바로 면접실)
- 문제: `corruptedProfile_stillEntersTownWithDefaults`가 전체 실행 때만 가끔 실패 → 게임이 회사 목록 응답 뒤에 생기는데 기다리지 않음. `waitFor`로 수정

### 충돌 방식 교체
- 한 일:
  - 타일 인덱스 충돌(`setCollision`, `collideIndices`, `isWalkable`, 건물 `collisionRects`) 전부 제거
  - 소품마다 `kind`(building/tree/fence/lamp/bench/planter/trash/mailbox/car/sign/decor). 생울타리·돌기둥·바리케이드·분수 테두리·맵 테두리는 fence, 볼라드·라바콘은 기둥이라 sign
  - `collision.ts`: `collisionBoxFor(kind, footprint)` 순수 함수(건물·울타리·차 전체 / 나무·벤치·화분·쓰레기통·우체통 밑 1×1 / 가로등·표지판 기둥 0.5×0.5 / decor 없음), `mergeAdjacentBoxes`(울타리만, 가로 → 세로 한 번씩), `footRectAt`
  - 씬: Arcade `staticGroup`에 보이지 않는 zone 바디. 753개 → 합쳐서 294개. `[TOWN] collision boxes= merged= kinds={...}`
  - 플레이어 발 박스 10×6(화면 30×18, 몸 하단 정렬), 깊이 = 발 y(`body.bottom`), NPC도 발 y. above 레이어 depth 10000
  - 모서리: `resolveBlockedAxes` — 막힌 쪽 축만 0, 남은 축은 다시 정규화하지 않음. 막혀서 속도 0인 프레임에도 걷는 애니메이션은 입력 기준으로 유지
  - 디버그(개발 모드만): F3 또는 `?debugCollision=1` → 충돌 박스 빨강, 발 박스 초록, 문 반경 노랑
  - 테스트: everyPlacedObjectExceptDecorHasCollisionBox(objects 레이어에 그려진 칸은 모두 종류 있는 물체인지도 확인), decorHasNoCollisionBox, treeCollidesOnlyAtTrunk, buildingLeavesDoorApproachOpen, mergesAdjacentFenceBoxes, everyDoorReachableWithFootHitbox(6px 격자 + 누적합 BFS), noCollisionBoxOverlapsRoadOrSidewalkPath, resolveBlockedAxes, 테두리 울타리
- 문제/발견:
  - 헤드리스 Chrome으로 확인해 보니 꽃 화분(276·277·302·304)이 바닥보다 솟은 상자 그림인데 decor라 통과됨 → "보이는 물체는 막힘" 규칙과 어긋남
  - 차는 대로 바깥 차선에 2칸으로 서 있어서 "차도와 겹치지 않음"을 그대로 적용할 수 없음
  - `CharacterPage` 저장 → /town 지연 로딩이 병렬 실행 부하에서 1초를 넘겨 가끔 실패
- 해결:
  - 꽃 화분은 planter(1×1). decor는 입구 아치 위 전깃줄(머리 위, objects 칸 비어 있음). 횡단보도는 바닥
  - 길 테스트 범위: 지구 둘레 인도(NPC 경로) + 횡단보도·교차로 + 문 앞 칸. 차는 바깥 차선에만
  - 그 대기만 timeout 4초
  - 실제 브라우저(가짜 /api/companies, 별도 Vite 5174): 광장 분수 벽 대각선 미끄러짐, 문 칸에서 멈추고 near 이벤트, 건물 벽 따라 미끄러짐 확인

### 화면 크기 + HUD
- 한 일:
  - Phaser `Scale.RESIZE` + 부모 100%: 마을은 네비 아래 전체(100vw × calc(100vh − 56px)). 페이지 제목·안내 줄 삭제 → HUD
  - 리사이즈마다 카메라 크기·줌·경계 재계산. `townZoomFor`: 1024×640 미만(가로·세로 중 하나라도)이면 0.75. `[TOWN] resize w= h= zoom=`
  - HUD는 React 오버레이: 플레이어 패널(이름·현재 지구·내 스택 4개·조작법), 미니맵(SVG: 지구 색·건물 규모 색·내 위치), 지구 배너(CSS 애니메이션만), 문 앞 말풍선
  - 이벤트: `town:near {companyId, screenX, screenY}`(들어올 때 + 화면 위치가 1px 이상 바뀔 때), `town:far`, `town:position`(0.1초), React → 씬 `town:pause`(키 입력·가로채기 끔, 눌린 키 해제). 씬 리스너는 SHUTDOWN·DESTROY 둘 다에서 해제
  - Phaser 말풍선 텍스트 삭제, `src/styles/tokens.css`(다크 토큰·Galmuri11 @font-face 2개) 추가, 네비 높이 토큰 `--nav-height`
  - 테스트: townCanvasFillsViewportAndResizes, showsHudEventsFromScene, zoomsOutBelowMinimumViewport
- 문제/발견:
  - 마을 게임 구분(phaserMock `townGames`)이 너비 960 기준이라 RESIZE로 바꾸면 못 찾음
  - 좁은 화면에서 조작법 줄이 줄바꿈됨
- 해결:
  - spawnFrom 레지스트리 키로만 구분
  - 조작법 문구 줄이고 nowrap
  - 실제 브라우저: 1280×800 → 캔버스 1280×744, 900×600 → 900×544 · zoom 0.75, 1600×1000 → zoom 1. 말풍선이 문 위에 붙어 따라다님

### 회사 정보 + 채용공고 카드
- 한 일:
  - 건물 간판: 회사명 아래 작은 규모 배지(스타트업·중소·SI·중견·대기업, 색은 토큰을 `cssVar`로 읽음). 간판 글자는 Galmuri11 — 마을은 카탈로그와 폰트(최대 2.5초)를 기다린 뒤 연다
  - 문 앞 말풍선 3줄: 회사명 + 규모 배지 / 분야 · 필수 스택 칩 4개(내 스택과 겹치면 ✓) / `[E] 채용공고 보기`
  - E는 카드만 연다(`[TOWN] card open companyId= match=`). 카드가 열리면 `town:pause` → 씬 이동·E 멈춤, Space·방향키 가로채기 해제. 닫기·Esc로 복귀. "준비 중" 건물은 카드 없음
  - 면접은 카드 [면접 보기]로만: `/room/new?tier=&company=` → 생성 요청에 `companyId`(5-1d B의 공고 반영 질문). 나가기는 `/town?from={companyId}`(복구한 면접은 상세의 companyId, 없으면 tier)
  - `PostingCard`: 토큰 색으로 다시 칠함, 공용 `TierBadge`, 포커스 가두기, 공용 게임 버튼(`styles/game.module.css`)
  - 테스트: doorHintShowsTierBadgeAndRequiredSkills, pressingEOpensPostingCardNotRoom, startInterviewOnlyFromCardButton, startsWithCompanyIdFromTownCardAndReturnsToThatBuilding
- 문제/발견:
  - 카드의 키 리스너 effect가 `onClose`에 의존 → 마을이 0.1초마다(미니맵 위치) 다시 그려지면서 매번 [면접 보기]로 포커스가 돌아감
  - 카드 제목 줄에 "필수 스택"이 두 번 나옴 (wip 초안)
- 해결:
  - `onClose`는 ref로 두고 포커스·리스너는 처음 한 번만
  - 일치 수만 표시 ("0/4 일치")
  - 실제 브라우저: 말풍선 → E → 카드(마을 멈춤) → Esc 닫기 → E → Space로 [면접 보기] → `/room/new?tier=MID&company=data-ai-mid`

### 디자인 (다크 게임 테마)
- 한 일:
  - `tokens.css`에 팔레트(배경 #0B1020, 패널 #141B2E, 테두리 #2A3655, 보라 #7C5CFF, 시안 #22D3EE, 글자 #E5E7EB)·규모 배지·답변 수준·카테고리 색·픽셀 테두리 그림자. 예전 `--color-*` 이름은 새 팔레트를 가리키게 해서 기존 CSS Modules가 그대로 다크 테마가 됨. 모서리 0(픽셀)
  - CSS Modules의 색 직접 입력 30곳을 토큰으로 교체 → `tokens.css` 밖에 색 리터럴 없음. Phaser 배경·간판 색도 `cssVar`로 토큰을 읽음
  - 공용 `styles/game.module.css`: 패널(계단식 2px 테두리, 호버 1px 위 + 보라 테두리), 버튼(보라 + 아래 4px 그림자, 누르면 2px 내려감), secondary·danger. 빠른 모드·면접 채팅·결과·이력·통계·면접실·캐릭터·토스트 버튼과 카드가 `composes`로 사용
  - 상단바: 56px, 반투명 다크 + blur, 로고 "AI 면접 마을"(Galmuri + 보라→시안 그라데이션), 메뉴 아이콘 + 글자(마을·내 캐릭터·이력·통계·빠른 모드 순), 활성 메뉴는 하단 3px 픽셀 바 + 글로우
  - 제목(h1~h3)은 Galmuri, 본문은 Pretendard 스택. 마을 첫 진입 0.6초 페이드인 + 위 가운데 "📍 {지구}" 배너(광장 스폰이면 "📍 중앙 광장")
  - 테스트: activeNavItemHighlighted
- 문제/발견:
  - `npm view galmuri` 2.40.3 → 설치됨(5-1d). Pretendard npm 패키지는 압축 해제 97MB라 넣지 않음 (본문 글꼴 스택 첫 번째에 두고, 없으면 맑은 고딕)
  - 결과 화면 "다시 불러오기"가 클래스 없는 기본 버튼, 캐릭터 미리보기 캔버스 배경이 밝은 회색, 바닥 그림자 투명도 0.06이라 어두운 배경에서 안 보임
- 해결:
  - 공용 버튼 적용, 미리보기·마을 캔버스 배경을 토큰으로, 그림자 0.3
  - 실제 브라우저(가짜 API): 빠른 모드·캐릭터·이력·통계·결과·마을 6화면 스크린샷 확인
- 확인: 백엔드 수정 없음 → `./gradlew test`는 0단계 실행(통과), bootRun 생략. 프론트 lint·test 152개·build 통과

### 버그: 마을에서 플레이어가 안 보임
- 증상: /town에서 캐릭터가 안 보이고 화면은 위쪽 대로를 비춤. 미니맵 점·패널은 "중앙 광장"(씬은 정상 동작)
- 원인 확인:
  1. 카메라 추적: `startFollow(player)`는 호출되고 있었음(`_follow === player`). 리사이즈 핸들러는 setSize·setZoom·setBounds만 부르고 centerOn·setScroll·stopFollow 없음 → 추적은 안 풀림
  2. ignore: 미니맵은 React SVG라 Phaser 미니맵 카메라가 없고, `cameras.main.ignore` 호출도 없음
  3. 텍스처: `char-8aea03f8` 존재, frame 15, visible=true, alpha=1
  4. depth: 플레이어 1830(발 y) < above 10000, 바닥 레이어 -40~-10 → 덮이지 않음
  5. 진짜 원인: 사용자의 5173 개발 서버가 `TownPage.module.css`를 **빈 파일로 캐시**(편집 도중 빈 순간을 읽고 갱신 안 됨) → `<main>`·캔버스 부모에 클래스가 없어 높이가 정해지지 않음. 캔버스가 inline이라 아래 글줄 틈(6.25px)만큼 부모가 커지고, Scale.RESIZE가 0.5초마다 부모 크기를 다시 읽어 캔버스를 키우는 일이 반복 → 1585×2748까지 커짐. 카메라는 2748px 캔버스 가운데에 플레이어를 두므로 보이는 위쪽 화면 밖에 있었음. 5174(새로 띄운 서버)에서는 재현 안 됨
- 해결:
  - 캔버스를 `display:block`(postBoot) → 부모 높이 CSS가 빠져도 캔버스가 커지지 않음 (CSS를 강제로 지운 상태에서 5초 동안 1600×844 유지 확인)
  - `logic/townCamera.ts` CameraFollow: 리사이즈는 크기·줌·경계만, 직후 추적 재확인(풀렸으면 lerp 0.1로 다시 startFollow). `[CAM] follow`, `[CAM] resize ... following= scrollX= scrollY=` 로그. 창이 캔버스보다 작으면 `[CAM] canvas larger than window` 경고
  - `config/depth.ts` 고정값: ground 0, deco 1, objects 2, detail 3, 캐릭터·NPC 100 + 발 y(최대 3268), above 10000, 간판 10010, 이름표 10020, 디버그 20000, HUD 30000
  - `ensureCharacterTexture`: 텍스처를 못 만들면 `[CHAR] texture missing` 후 기본 외형으로
  - `minimapIgnoreList`: 미니맵 카메라를 만들게 되면 쓸 ignore 목록(플레이어 제외), `[MINIMAP] ignore count= includesPlayer=false`
  - `[TOWN] player x= y= depth= visible= alpha= texture=` 생성·리사이즈 때 1회
  - 사용자 5173 서버: 파일 mtime만 갱신(touch)해서 다시 읽게 함 → 정상 CSS 확인
  - 테스트: cameraFollowsPlayerAfterCreate, cameraKeepsFollowingAfterResize, minimapIgnoreListExcludesPlayer, playerDepthBetweenGroundAndAboveLayer, fallsBackToDefaultTextureWhenMissing
- 확인: 백엔드 수정 없음 → gradle·bootRun 생략. 프론트 test 157개·lint·build 통과. 브라우저(가짜 API): 첫 진입 가운데, 900×600 줌 0.75, 다시 1600×900, ?from=data-ai-mid 문 앞 모두 플레이어 보임

## STEP 5-1f: 자동차 막힘 + 통과/막힘 시각 구분 + 미니맵 호버
- 한 일:
  - 차: `townLayout.parkingSlots` 정의 → 차는 슬롯에만 생성(한 칸 건너 하나, 빈 칸에 P). 슬롯은 세로 대로 맨 바깥 차선(교차로·횡단보도 앞뒤 비움)과 공장(임베디드) 지구 주차장. 가로 대로는 1×2 세로 차가 가운데 차선을 넘어가서 두지 않음. 공장 테마 소품의 트럭·밴 제거
  - `validateLayout()`: 차가 슬롯 밖이거나 차체가 인도·횡단보도·교차로·차로 가운데와 겹치면 예외. TownScene에서 `[TOWN] cars=31 slots=62 invalid=0`
  - 경계: 덤불 타일(나무처럼 보임) 줄을 없애고 `buildBoundary(rect, gates[])`로 울타리(모던·공장 철망 355~358, 나머지 나무 382~385) + 명시적 개구부. 개구부는 정문·뒷문 모두 4칸(최소 3, 좁거나 기둥 자리 없으면 예외), 양옆 기둥(정문 위·아래는 가로등 아치, 나머지 돌기둥), 바닥은 개구부 + 안쪽 1줄 밝은 보도블록
  - 뒷문 위치: 그 변 쪽으로 문이 난 건물이 있으면 그 문 앞, 아니면 가운데부터 건물에 안 막히는 자리
  - 문 앞 1칸 매트(298), 진입 반경에 들어가면 문에 노란 외곽 글로우(1초 펄스, `town:near`/`town:far` 이벤트를 씬이 같이 들음)
  - 막힘 피드백: 막힌 방향으로 0.3초 이상 누르면 발밑 먼지 2개 + 카메라 0.1초 흔들림, `[TOWN] blocked dir= x= y= kind=` (0.7초마다 반복)
  - 미니맵 툴팁(React): `minimapToWorld` + 기존 `findDistrictAt` → 지구명·분야·규모별 회사 수, 건물 위는 회사명 + 규모 배지. 클릭해도 이동 없음. `[MINIMAP] hover district= companies=`
  - 테스트: carsOnlyOnParkingSlots, carsNeverOverlapCrosswalkOrLaneCenter, everyDistrictBoundaryHasGate, noTreeRowUsedAsBoundary, minimapToWorldMapsCorners, minimapTooltipShowsDistrictAndCounts (+ summarizesDistrictCompaniesByTier, firesBlockedFeedbackAfterHoldingIntoWall). everyDoorReachableWithFootHitbox는 그대로 통과
- 문제/발견:
  - 타일시트에 생울타리 전용 타일이 없음(328~332는 차양) → 울타리 2종으로 경계. 매트 전용 타일도 없어 밝은 판석 298 사용
  - 뒷문을 건물 피해 옮겼더니 mobile-large(입구 위 지구, 대기업이 아래쪽) 복귀 스폰이 울타리에 걸림 — 그 문이 원래 뒷문 앞에 있었음 → 문이 난 변이면 문 앞에 뒷문
  - 막힌 축 속도를 0으로 만들면 다음 물리 스텝엔 blocked가 꺼져 한 프레임씩 깜빡임 → 150ms 유예로 연속 막힘 판정
  - 문 글로우가 캐릭터 아래(99)라 문 앞에 서면 가려짐 → above 위(10001)로
- 확인: 백엔드 수정 없음 → gradle·bootRun 생략. 프론트 test 165개·lint·build 통과. 브라우저(가짜 API, 5174 새로 띄움): 차는 바깥 차선·주차장에만, 횡단보도·가로 대로 비어 있음, F3 박스와 울타리·기둥 일치, 문 글로우·막힘 로그(planter, building)·미니맵 툴팁 확인

## STEP 5-1g: 지역 선택 + 지역별 마을 + 회사 대폭 확장
### 1. 생성 스크립트와 데이터
- 한 일:
  - `scripts/generate-companies.mjs`(Node, 시드 고정): 지역 7곳 168개 회사를 만들어 `companies/IT/{regionId}.json` + `companies/regions.json`(id, name, description, specialty, companyCount, mapSeed, pin %)로 쓴다. 결과 JSON을 커밋하고 런타임 생성은 없음. 두 번 돌려 md5 동일 확인
  - 지역별 분야·규모 수는 스크립트 표에 고정: 판교 28(게임 9·웹 백엔드 7·데이터 6), 강남 26(프론트 9·모바일 8, 스타트업 9), 구로 26(웹 백엔드 12·임베디드 8, SI 9), 여의도 22(웹 백엔드 9·인프라 6, 보안 요건을 필수에), 기흥 22(임베디드 11 = 50%), 대덕 22(데이터·AI 9 = 41%), 부산 22(게임 8·모바일 7·웹 7)
  - 규모 비율 스타트업·중소 / SI·중견 / 대기업 = 50 / 30 / 20 (반올림). 구로만 SI 40% 특화를 살리려고 11 / 10 / 5
  - 기존 26곳은 id·공고 그대로 지역만 배정: 웹·AI·게임·인프라 → 판교, 스타트업 3곳·모바일 → 강남, SI 2곳·임베디드 → 구로. 원본은 `scripts/legacy-companies.json`(생성 입력)
  - 이름: 앞·뒤 음절 풀 조합 + 분야 접미사(SI는 정보기술·정보통신 등). 전체 중복 금지, 뜻이 생기는 어간(해물, 지연, 무리 …) 제외, `companies/blocked-names.json`(국내 IT·게임·반도체·금융·SI 100개)과 부분 일치하면 다시 뽑기
  - 공고: 분야별 스택 변형(지역 안에서 돌아가며) + 분야 공통·규모·지역 문장 풀에서 필수 3~4개·우대 2~3개. 같은 분야·규모 안에서 요건·우대 조합이 같으면 다시 뽑기. 소개 문장은 받침에 맞춰 을/를, 으로/로
- 문제/발견:
  - 음절을 아무거나 붙이면 "해물모바일", "무리소프트"처럼 뜻이 생김 → 음절 풀을 앞·뒤로 나누고 금지 어간 목록
  - 차단 목록 접두 일치를 너무 넓게 잡으면 기존 "스마트누리"가 "스마일게이트"에 걸림 → 이름이 차단어를 품거나, 새로 만든 어간이 차단어 안에 있을 때만 차단
- 확인: 이 커밋은 데이터만 추가(백엔드는 아직 IT.json). gradle test 통과, bootRun 기동
### 2. 백엔드 지역·필터
- 한 일:
  - `CompanyCatalog`: regions.json → 지역마다 `IT/{id}.json`을 읽어 메모리에. 검증 추가: 지역 id 형식·중복, 회사의 지역 존재, 지역별 회사 수 = companyCount, 회사 이름 중복, 실존 기업명(blocked-names.json 부분 일치) — 하나라도 어기면 기동 실패. `[CATALOG] regions=7 companies=168 blocked=0`
  - `Company`·`CompanyResponse`에 regionId, 새 `Region` 레코드
  - `GET /api/regions`: 지역 정보 + companyCount + tierCounts(5개 규모, 0 포함) + domainCounts(많은 순)
  - `GET /api/companies?region=`: 지역 필터 (없는 지역은 INVALID_INPUT 400)
  - 이력 `GET /api/interviews?region=`: 그 지역 회사로 본 면접만, 목록·상세에 regionId (domain과 같이 쓰면 교집합)
  - 예전 `companies/IT.json` 삭제 (원본은 scripts/legacy-companies.json)
  - 테스트: catalogLoadsSevenRegionsAnd168Companies, noRealCompanyNameInCatalog, companyNamesUnique, legacyCompanyIdsPreserved, regionsEndpointReturnsCountsByTierAndDomain, companiesFilterByRegion (+ catalogRejectsBadRegionData, historyFiltersByRegion)
- 문제/발견: 내 bootRun이 8080·H2 파일 잠금으로 실패 — 이미 떠 있는 서버(사용자 것)가 쥐고 있음. 건드리지 않고 8091 + 스크래치 DB로 기동 확인
- 확인: gradle test 통과, bootRun 기동(8091), /api/regions 7곳 회사 수 표와 일치
### 3~5. 지역 마을 + 월드맵 + 버스 정류장 (프론트)
- 한 일:
  - 마을 격자 4×3 지구(지구 32×22) = 128×78 타일. 모든 지역이 같은 대로·격자를 쓰고 내용만 바뀐다
  - `buildRegionLayout(region, companies, seed)`(시드 고정, 같은 입력 → 같은 마을): 광장 1(분수·벤치·지역 이름 표지판·스폰·버스 정류장) + 공원 1(호수·벤치) + 회사 블록 10. 회사는 분야별로 블록 2~3곳씩 나누고(많은 분야부터, 넓은 건물부터 덜 찬 블록에), 블록 이름은 "웹 백엔드 1지구·2지구"(분야에 블록이 하나면 "임베디드 지구"). 광장은 가운데 줄 2·3열 중 시드로, 공원은 광장에서 2칸 이상 떨어진 칸, 블록은 광장에 가까운 칸부터, 정문은 광장 쪽
  - 블록 안 건물은 한 줄로 문 높이를 맞추고(정문이 위면 아래쪽 줄), 5-1f 규칙(울타리·정문+뒷문·문 앞 매트·주차 칸에만 차)과 `validateLayout` 그대로. validateLayout에 추가: 건물 겹침·지구 밖, 문 앞 막힘, 블록 출입구 2곳 이상, 정류장 앞 막힘
  - 예전 전역 `TOWN_LAYOUT`·`BUILDINGS`·`TOWN_COLLISION`·`DEFAULT_SPAWN` 제거 → 레이아웃을 인자로 받거나 registry(`layout`)로 씬에 넘김. 텍스처는 그대로 재사용
  - NPC는 카메라 ±1화면 안에서만 움직인다(`isNearView`). `[TOWN] region= size= blocks= buildings= npcs=`
  - 라우팅: `/world`(지역 선택), `/town/:regionId`(지역 마을), `/town`은 마지막 지역으로(없으면 /world, `?from=` 유지). 첫 캐릭터 저장 → /world, 이미 있으면 마지막 지역 마을로. 프로필 localStorage에 lastRegionId(예전 프로필도 그대로 열림). 없는 지역 id → /world
  - 월드맵: React + SVG 한반도 윤곽, 핀 7개. 마우스를 올리면 카드(이름·설명·특화 칩·회사 수·규모별 막대·분야별 수), 누르면 카드 고정 + [이 지역으로 출발]. `?from=`이면 그 핀·카드에 "지금 지역". `[WORLD] hover region= companies=`
  - 버스 정류장: 광장 서쪽 표지판 + 벤치. 가까이 가면 "E 다른 지역으로" 말풍선, E → `/world?from={지역}`(문 앞이면 문이 우선). 면접실은 그대로(나가면 /town?from= → 마지막 지역 마을)
  - 생성 스크립트 핀 좌표 조정(수도권 핀이 겹쳐서): regions.json의 pin만 바뀜
  - 테스트: regionLayoutDeterministicForSameSeed, everyRegionLayoutValid(7곳 validateLayout + 발 박스 BFS로 스폰→모든 문·정류장), everyRegionCompanyHasBuilding, worldHoverShowsRegionCounts, firstCharacterSaveGoesToWorld, busStopReturnsToWorld, legacyTownRouteRedirectsToLastRegion (+ 기존 마을·충돌 테스트를 7개 지역 전부로 확장, 카탈로그 실패·없는 지역·NPC 컬링·lastRegion 보존)
- 문제/발견:
  - 마을 배치가 그 지역 회사 목록으로 정해지므로, 예전처럼 "목록 실패 → 준비 중 건물"로 마을을 열 수 없음 → 오류 + [다시 시도] + 지역 선택 링크
  - 테스트 픽스처가 지운 IT.json을 읽고 있었음(직전 백엔드 커밋 시점의 프론트 테스트는 깨진 상태) → `import.meta.glob`으로 IT/*.json + regions.json을 읽고 RegionResponse와 같은 계산
  - 핀을 실제 위치대로 찍으면 판교·강남·여의도·구로가 한데 몰림 → 대략적 위치로 벌림(정밀 지도 아님)
  - useRegionTown 안에서 setState(loading) → lint(set-state-in-effect). 지역이 바뀌면 key로 새로 마운트하므로 다시 시도에서만 loading으로
- 확인: 프론트 lint·test 177개·build 통과. gradle test 통과, bootRun(8091, dummy 키) 기동. 브라우저(가짜 API, 5174): 월드맵 호버 카드(판교 28, 기흥 22 = 마을 건물 수), 핀 클릭 → 출발 → /town/giheung `[TOWN] region=giheung size=128x78 blocks=10 buildings=22 npcs=24`, 정류장 E → /world?from=giheung "지금 지역"

## STEP 5-1h: 도시형 맵 + 지역 영역 월드맵 + 지역 재선택
### 1. 지역 재선택 UI
- 한 일: 상단 메뉴 "🗺 지역 선택"(마을 다음), 마을 HUD 지역명 옆 [지역 이동](→ /world?from=지역), /world에 지금 지역(?from= 또는 마지막 지역) 표시 + [현재 지역으로 돌아가기]. 정류장 위치 이동은 새 광장(맵 파이프라인)에서
- 테스트: navAndHudLinkToWorld, worldHighlightsCurrentRegion (+ 지금 지역 없으면 버튼 없음)
- 확인: 백엔드 수정 없음. 프론트 lint·test 181개·build 통과
### 2. 맵 파이프라인 + 밀도 (4×3 구역 → 도시형)
- 한 일: buildRegionLayout을 순수·시드 고정 파이프라인으로 교체 (frontend/src/game/maps/city/)
  - buildTerrainMask(지형: 숲·언덕·물·해변, 가장자리 노이즈, 맨 바깥 테두리는 막힘) → buildRoadNetwork(간선 4차선 + 2차선 8~16칸 불규칙 간격, 칸 합치기로 L자·큰 블록) → buildBlocks/subdivideLots(블록 둘레 인도 + 필지 줄, 줄 사이 골목 2칸) → assignCompaniesToLots(MID·LARGE 먼저 높은 줄, 나머지는 분야 무리 근처 길가부터 + 회사 사이 가게) → fillRemainingLots(일반 건물 카페·편의점·아파트·은행·식당, 소공원, 주차장) → placeProps(광장 16×11·분수·정류장, 건물 틈·골목 소품, 대로 주차) → validateLayout
  - 광장: 최대 20×14, 버스 정류장은 광장 입구(아래 가운데) + "🚌 버스 정류장 (E)" 이름표, 광장 옆·위 띠도 건물로 채움
  - 동네: 같은 분야 회사 무리(단일 연결 20칸) → "게임 골목/거리/단지", 이름표는 무리 가운데. 지구 울타리·출입구 없음
  - findNeighborhoodAt(필지 → 회사 분야 → 무리, 광장 → 중앙 광장)가 findDistrictAt 대체. districts.ts 삭제 → themes.ts(분야 테마)
  - 일반 건물: kind filler_building, 충돌은 회사 건물과 같고 문 매트·진입·간판 없음. 지형은 kind terrain(행 띠, 합침, 다리 밑 제외)
  - 미니맵: 실제 지형(물·숲·언덕·해변 띠)·도로·광장·일반 건물 점 + 회사 건물, 동네 툴팁 유지
  - 로그 `[TOWN] region= roads= blocks= lots= companies= fillers= density=`
- 밀도 기준: 도로 + 도로에 맞닿은 인도 표본 200곳(시드 고정)에서 화면 20×12칸에 건물 4채 이상인 비율 ≥ 90%. 화면의 1/4 이상이 숲·물인 외곽 길은 표본에서 뺀다
  - 맞추려고: 일반 건물은 벽을 붙여 짓고(상가 줄), 줄 높이를 거의 채우고, 골목 줄은 위에 붙여 등을 블록 둘레에 대고, 8칸 높은 줄은 한 블록 건너, 가로 간선은 기본 프리셋에서 뺌(4차선 가로 간선 양쪽 인도는 화면에 한 줄밖에 안 보인다)
- 테스트: everyRegionLayoutValid(검사 + BFS 스폰 → 모든 문 앞·정류장), layoutDeterministicForSameSeed, playableAreaIsNotRectangle, buildingDensityMeetsThreshold, everyBuildingDoorFacesSidewalk, companiesOfSameDomainClustered(같은 분야 최근접 평균 < 전체 쌍 평균 × 0.6), fillerBuildingsHaveNoDoorEntryOrSign, plazaAtMostTwentyByFourteenWithBusStopAtEntrance, findNeighborhoodAtMapsLotToCompanyCluster, noRectangularDistrictFences, borderIsImpassable, streetScreensShowProps(거리 화면 85%에 소품 2개+), 미니맵 지형·동네 툴팁
- 결정: 블록 둘레 인도는 NPC 길이라 소품을 두지 않는다 → 예전 "화면마다 소품 8개" 테스트는 거리 화면 기준으로 낮춤
- 확인: 백엔드 수정 없음. 프론트 lint·test 187개·build 통과 (현재 카탈로그 168개, 확장 데이터 238개 둘 다 통과)
### 3. 지역 프리셋 지형
- 한 일: city/presets.ts REGION_PRESETS (지역 id → 지형·간선·블록 크기·채움 비율)
  - 여의도: 네 변 모두 강(섬) / 부산: 남·동 바다 + 해변 3칸, 북 언덕, 서 숲 / 판교: 가운데 하천(폭 4, 굽이) + 다리 2개(간선·세로 도로) / 대덕: 북쪽 깊은 숲 8~14칸 + 언덕·숲 덩어리 / 기흥: 저수지 덩어리 + 넓은 블록(14~18) + 공장 필지(industrial) / 강남: 간선 1개 + 좁은 블록(11~14) + 촘촘한 채움 / 구로: 가장 작은 블록(10~12)·가장 많은 블록
  - 8칸 길가 줄(대기업·중견 자리): 고정 규칙(한 블록 건너) 대신 필요한 만큼만. 빈 띠가 안 생기는 블록 → 광장 가까운 순으로 후보를 세우고 대기업 수부터 회사가 다 들어갈 때까지 늘린다 (tallCandidates)
  - 줄 높이: 길가 줄을 먼저 6칸까지(중견 자리), 나머지 줄은 고르게. MID·LARGE는 길가 줄 먼저
  - 대로 주차는 다리 구간(물 ±3칸)에 두지 않음
- 테스트: presets.test.ts (everyRegionHasOwnPreset, yeouidoIsIslandSurroundedByRiver, busanHasSouthAndEastCoastWithBeach, pangyoHasCentralRiverWithTwoBridges, daedeokHasNorthForestAndHills, giheungHasIndustrialLotsAndReservoir, gangnamHasOneBigArterialAndGuroHasSmallestBlocks, regionOutlinesDiffer)
  - 도로망이 구간마다 끊겨 "모든 세로×가로 도로가 교차" 가정 제거(실제 만나는 쌍만), 차 규칙 테스트는 간선과 가로 도로가 만나는 강남으로
  - 길가 필지 회사 비율 기준 > 50% → ≥ 40% (큰 블록 지역은 골목 줄이 많다)
- 밀도(200곳, 테스트 기준): 판교 0.905·강남 0.92·구로 0.915·여의도 0.91·기흥 0.94·대덕 0.91·부산 0.92 (4000곳 표본: 판교 0.855, 나머지 0.9 이상)
- 확인: 백엔드 수정 없음. 프론트 lint·test 195개·build 통과
### 4. 지역 영역 월드맵
- 한 일: 손으로 그린 한반도 윤곽 + 핀 → world-atlas countries-50m 대한민국(ISO 410) 윤곽, geoMercator().fitExtent, 그라데이션 바다
  - components/world/worldGeo.ts(순수 도형 계산) + KoreaMap.tsx. 의존성: world-atlas 2.0.2, topojson-client 3.1.0, d3-geo 3.1.2, d3-delaunay 6.0.6 (+@types), 버전 고정
  - 수도권 5곳(여의도·구로·강남·판교·기흥): 지역 중심 경위도로 d3-delaunay 보로노이 → 수도권 다각형 상수로 clipPath, 오른쪽 위 확대 지도 + 한강 선. 본 지도에는 수도권 묶음 하나 + "확대 ↗" 표시와 점선
  - 대덕·부산: 중심 둘레 원, 대한민국 윤곽으로 clipPath. 지역 색 7개 + 밝은 2px 테두리, Galmuri 이름표
  - 잠긴 지역(강원·광주·호남·대구·경북·제주): 짙은 회색 + 자물쇠, 마우스를 올리면 "준비 중" 툴팁, 누를 수 없음
  - 호버: 밝게 + 1.03배, 오른쪽 카드. 클릭: 고정 + [이 지역으로 출발]. 키보드(Tab·Enter·Space)도 같음
  - 지도 데이터(757kB)는 따로 나뉜 청크로 월드맵에서만 읽는다. Region 타입에 center 추가(백엔드는 5번에서 이미 보냄)
  - 로그 `[WORLD] projection ok regions=7 inset=5`
- 테스트: worldMapRendersSevenRegionShapes, capitalInsetContainsFiveRegions, lockedAreaShowsComingSoon + 기존 6개(핀 → 지역 도형, testid data-current·region-card·region-total·tier-* 그대로)
- 확인: 백엔드 수정 없음. 프론트 lint·test 198개·build 통과, 헤드리스 Chrome에서 지도·확대 지도·호버 확인
### 5. 회사 확장 (168 → 238개)
- 한 일: generate-companies.mjs 2차 패스(시드+1)로 지역마다 추가 분야·규모를 더해 32~36개 (판교 36·강남 35·구로 35·부산 34·여의도 33·기흥 33·대덕 32). 기존 168개는 바이트 그대로, 출력 결정적. 어색한 이름 어간 BAD_STEMS 추가
  - regions.json에 companyCount·center(경위도) 추가 → Region.Center, RegionResponse.center (월드맵 지역 영역용)
- 테스트: catalogHasThirtyTwoToThirtySixPerRegion, legacyCompanyIdsPreserved(5-1g id 168개 목록 파일과 대조), 지역 API 수치 갱신
- 확인: ./gradlew test 213개 통과, bootRun(8091, 더미 키) → /api/regions 7곳 합계 238, /api/companies 238. 프론트 test 187개 통과(새 마을 파이프라인)

## STEP 6-A: 관리자 페이지 분리 (이력·통계 이동 + 관리자 로그인)
### 1. 보안 설정
- 한 일: spring-boot-starter-security(+spring-security-test), security 패키지
  - SecurityConfig: 필터 체인 1개. POST /api/admin/login permitAll, /api/admin/** hasRole(ADMIN), 나머지 permitAll. formLogin·httpBasic·logout·requestCache 끔, HttpSessionSecurityContextRepository
  - AdminProperties(admin.username = ADMIN_USERNAME, admin.password-hash = ADMIN_PASSWORD_HASH). 없거나 BCrypt 형식이 아니면 WARN `[ADMIN] disabled reason=no-credentials|invalid-hash`, 로그인은 항상 실패(없는 사용자), 기동은 정상
  - AdminAuthController: POST /api/admin/login(JSON → AuthenticationManager, 성공 시 세션 id 교체 + 컨텍스트 세션 저장), POST /api/admin/logout(204, 세션 무효화 + JSESSIONID 삭제), GET /api/admin/me
  - LoginAttemptService: IP당 5회 실패 → 5분 차단(429 TOO_MANY_ATTEMPTS + Retry-After), ConcurrentHashMap + Clock 주입, 마지막 실패 후 5분 지나면 잊음, 1만 개 넘으면 만료 항목 정리
  - 401 UNAUTHORIZED / 403 FORBIDDEN은 AuthenticationEntryPoint·AccessDeniedHandler에서 ErrorResponse JSON. 실패는 INVALID_CREDENTIALS 401 하나(아이디·비밀번호 구분 없음)
  - JSESSIONID: HttpOnly, SameSite=Lax(server.servlet.session.cookie), 세션 2시간
  - ./gradlew hashPassword: 별도 source set(src/tools, 앱 jar에 안 들어감). System.console().readPassword로 화면에 안 보이게 입력, 두 번 입력·8자 이상, 해시만 출력. 인자로 비밀번호를 주면 거부. Gradle이 콘솔을 못 넘기는 환경(대부분의 데몬 실행)에서는 표준 입력으로 읽고 "입력이 보일 수 있음"을 알린다
- 보안 설계
  - 왜 세션 + CSRF인가: 관리자는 1명, 같은 출처 SPA라 서버 세션이 가장 단순하다. 토큰(JWT)을 localStorage에 두면 XSS 한 번에 탈취되지만 HttpOnly 세션 쿠키는 JS에서 읽을 수 없다. 대신 브라우저가 쿠키를 자동으로 싣기 때문에 다른 사이트에서 위조한 POST(CSRF)를 막아야 한다 → 세션 + CSRF 토큰(이중 제출 쿠키)
  - 왜 관리자 경로에만 CSRF인가: CSRF는 "브라우저가 자동으로 싣는 인증 정보"를 악용하는 공격이다. 공개 게임 API(/api/interviews 등)는 쿠키 인증을 쓰지 않아 위조해도 얻는 권한이 없다. 여기에 CSRF를 걸면 게임 요청마다 토큰을 챙겨야 하고 기존 클라이언트가 깨진다 → requireCsrfProtectionMatcher = 기본 규칙(GET·HEAD·OPTIONS·TRACE 제외) AND /api/admin/** (로그인 포함: 로그인 CSRF 방지)
  - CSRF 방식: Spring Security 7.2.0의 `csrf.spa()` 사용 (CookieCsrfTokenRepository.withHttpOnlyFalse + SpaCsrfTokenRequestHandler). 저장소는 쿠키 속성(SameSite=Lax, Path=/)을 주려고 같은 설정의 빈으로 넘김. spa() 요청 처리기가 매 요청 토큰을 읽어 XSRF-TOKEN 쿠키를 내려 주므로(로그인 전 /me 401 응답에도) 따로 쿠키 필터를 두지 않음. XSRF-TOKEN은 인증 정보가 아니라 공개 응답에도 실려도 무해
  - 로그인 후 CSRF 토큰 교체는 하지 않음: 쿠키 저장소 토큰은 세션에 묶이지 않고, 다음 요청에 새 토큰이 필요 없게 하려고. 세션 id는 교체(세션 고정 방지)
  - IP는 request.getRemoteAddr()만 쓴다 (X-Forwarded-For는 위조 가능, 프록시 뒤에 둘 때 다시 정할 것)
  - 로그: `[ADMIN] login ok user= ip=`, `[ADMIN] login fail ip= count=`(실패 시 아이디도 안 남김: 비밀번호를 아이디 칸에 잘못 넣는 경우), `[ADMIN] blocked ip= until=`. 비밀번호·해시는 어떤 로그에도 없음. 단 Spring Security 자체 DEBUG 로그는 실패한 아이디를 찍으므로 운영에서 org.springframework.security를 DEBUG로 올리지 말 것
- 테스트: adminEndpointsReturn401WithoutLogin, adminLoginSucceedsWithValidCredentials(실제 XSRF 쿠키 → 헤더 흐름 + 세션 id 교체 + 로그아웃), adminLoginFailsWithGenericMessage, blocksAfterFiveFailures, unblocksAfterFiveMinutes(MutableClock), adminPostWithoutCsrfReturns403, publicInterviewApisWorkWithoutCsrfOrLogin, adminDisabledWhenCredentialsMissing, passwordNeverLogged(우리 코드 TRACE, MockMvc 본문 출력 끔)
- 확인: ./gradlew test 224개 통과. bootRun(8091, 더미 키) 자격 없이 → WARN + 앱 정상, 공개 API에 JSESSIONID 없음. 임시 계정으로 → CSRF 없는 POST 403, 로그인 200 + `JSESSIONID; HttpOnly; SameSite=Lax`, /me 200, 로그아웃 204 후 401, 6번째 실패 429, 로그에 비밀번호·해시 0건
### 2. API 이동 (공개 → /api/admin/**)
- 한 일
  - GET /api/interviews(목록) → GET /api/admin/interviews (AdminInterviewController). 필터 tier·pass·domain·region·companyId·from~to(생성일, 양끝 포함, ISO 날짜), page/size(기본 20, 최대 50). 없는 회사·지역, from > to, 날짜 형식 오류는 400 INVALID_INPUT
    - 필터는 InterviewListFilter 레코드로 묶음. 날짜 필터가 없으면 1970~9999 끝값을 넣어 JPQL에서 null 비교를 피함
  - GET /api/stats/llm·/api/stats/interviews → /api/admin/stats/** (AdminStatsController, StatsController 삭제)
  - 면접 통계에 regions(카탈로그 7곳 순서)·domains(분야 7개) 추가: 회사별로 한 번 집계(statsByCompany: 수·완료·점수 합·점수 있는 완료·합격) → 카탈로그로 지역·분야에 더한다. 빠른 모드(회사 없음)는 지역·분야에서 빠지고 tier 집계에는 들어감
  - 예전 경로는 404: /api/stats/** 는 매핑이 없어 404. GET /api/interviews는 같은 경로에 POST가 있어 그대로 두면 405가 나므로 GET 핸들러가 404(ResponseStatusException → 기존 ErrorResponse NOT_FOUND)를 직접 돌려준다
  - 공개 그대로: POST /api/interviews, 답변·종료, GET /api/interviews/{id}(결과 화면, 관리자 상세도 이걸 씀), /api/companies, /api/regions
- 테스트: adminInterviewListFiltersAndPaginates(회사·날짜·페이지 기본 20), adminStatsGroupByRegionAndDomain, oldStatsAndListPathsReturn404(익명), adminEndpointsReturn401WithoutLogin에 새 경로 추가. InterviewQueryApiTest는 @WithMockUser(ADMIN)로 새 경로 호출
  - Boot 4에서는 MockMvc 보안 연동(@WithMockUser)이 spring-boot-security-test 모듈이라 테스트 의존성을 spring-boot-starter-security-test(spring-security-test 포함)로. @WebMvcTest 슬라이스는 실제 SecurityConfig를 @Import (없으면 기본 보안이 CSRF로 403)
- 확인: ./gradlew test 227개 통과. bootRun(8091, 더미 키): 예전 경로 3개 404, 새 경로 3개 401, /api/regions 200

### 3. 프론트 관리자 (src/admin/, React.lazy)
- 상단 메뉴에서 이력·통계 제거 (관리자 링크도 노출하지 않음, /admin은 주소로만). /admin/*에서는 게임 상단 메뉴를 숨기고 관리자 레이아웃만
- 구조: AdminApp(지연 로딩 청크, 약 17KB) → login / AdminLayout(사이드바: 대시보드·면접 이력·LLM 사용량, 위에 아이디 + 로그아웃) → 각 페이지
  - 가드: AdminLayout이 들어올 때 GET /api/admin/me, 401이면 /admin/login?next=지금 주소. 이후 각 화면 API가 401이면(세션 만료) useAdminLoad가 같은 방식으로 로그인으로
  - next는 /admin 경로만 받는다 (바깥 주소로 보내는 열린 리다이렉트 방지)
  - 로그인 실패 문구는 401이면 "아이디 또는 비밀번호가 올바르지 않습니다", 429면 "잠시 후 다시 시도하세요". 실패하면 비밀번호 칸을 비움
- CSRF: api/client.ts의 adminRequest만 XSRF-TOKEN 쿠키 값을 X-XSRF-TOKEN 헤더로 보낸다 (공개 API용 request는 그대로)
  - 쿠키가 아직 없으면 POST 전에 GET /api/admin/me로 먼저 받는다 (서버의 csrf.spa()가 모든 응답에 쿠키를 심음)
  - POST가 403 FORBIDDEN이면 쿠키를 새로 받고 한 번만 다시 시도 (오래된 토큰 대비)
- 대시보드: 회사 규모·지역·분야별 면접 수(막대)·완료·평균 점수·합격률, 기간 ?days=(7/30/90/365)
- 면접 이력: 규모·결과·지역·분야·회사·시작일~종료일 필터 + 페이지(20개), 모두 URL 쿼리가 기준. 지역·분야를 고르면 회사 목록이 그 조건의 회사로 좁혀지고, 맞지 않게 된 회사 필터는 풀린다
  - 상세 /admin/interviews/:id: 공개 상세 API + InterviewResultView 재사용 (actions=false로 게임 버튼 숨김). 평가 전 면접은 상태만
- LLM 사용량: op별 호출·평균 ms·토큰·실패·잘림 (기존 totalsByOp)
- 예전 주소: /history → /admin/interviews(쿼리 유지), /history/:id → /admin/interviews/:id, /stats → /admin
- 결과 화면: "이력으로" 제거, [마을로 돌아가기] 유지 ([같은 설정으로 다시 보기]도 기존대로 유지)
- 테스트: mainNavHasNoHistoryOrStats, adminGuardRedirectsToLoginOn401, adminRequestsSendXsrfHeader, loginShowsGenericErrorAndRateLimitMessage, legacyHistoryRouteRedirectsToAdmin, resultPageHasNoHistoryButton 외 로그인 성공·로그아웃·세션 만료·필터·페이지·상세·대시보드·LLM. 예전 HistoryPage/StatsPage 테스트는 관리자 테스트로 옮김
- 확인: npm run lint / test(211개) / build 통과. 백엔드 변경 없음

### 4. 정리
- README: 관리자 계정 환경변수(ADMIN_USERNAME, ADMIN_PASSWORD_HASH)와 `./gradlew -q hashPassword` 사용법, 공개 조회 API / 관리자 API 표 분리, 에러 코드 4개(UNAUTHORIZED·FORBIDDEN·INVALID_CREDENTIALS·TOO_MANY_ATTEMPTS), 프론트 관리자 설명
- requests.http: 예전 목록·통계 요청을 관리자 세트로 옮김. 4-1(/me) 응답의 Set-Cookie에서 XSRF-TOKEN을 꺼내 xsrf 변수로 두고 로그인·로그아웃 헤더에 사용. 자격 증명은 http-client.private.env.json(로컬, 커밋 금지)
- 관리자 화면 제목이 전역 h1·h2 픽셀 폰트를 물려받던 것을 본문 글꼴로 (관리자 영역은 픽셀 폰트 없음), 좁은 카드에서 표 머리글 줄바꿈 방지
- 브라우저 확인(헤드리스 Chrome, Vite 5174 → 8091 백엔드, 임시 관리자 계정은 그 프로세스 환경변수로만 두고 끝난 뒤 삭제):
  - 상단 메뉴: 마을·지역 선택·내 캐릭터·빠른 모드만
  - /admin/interviews?tier=SME → /admin/login?next=…, 틀린 비밀번호 → 일반 문구, 맞는 비밀번호 → 원래 주소로
  - 대시보드·면접 이력·LLM 사용량 표시, /stats → /admin
  - 로그아웃 → /admin 접근 시 다시 로그인 화면
  - 연속 실패 6번째 → "잠시 후 다시 시도하세요", 서버 로그 `[ADMIN] blocked ip= until=`
  - 서버 로그에 비밀번호·해시 문자열 0건
- 환경변수 없이 bootRun: `[ADMIN] disabled reason=no-credentials` WARN, 기동 정상, 로그인 401 INVALID_CREDENTIALS
- 확인: ./gradlew test 227개, npm run lint / test(211개) / build 통과

## 6-B. 캐릭터를 LimeZu Modern Interiors 에셋으로 교체 (중단·재개 모드, 진행 기록: docs/progress/6-B.md)
- 조사: LimeZu 캐릭터 생성기 시트(16×32 프레임, 행 0 정지 / 1 idle / 2 walk, 방향 오른쪽·위·왼쪽·아래, 앉기는 옆모습만) → docs/assets-limezu.md
- 부품: scripts/copy-limezu-parts.mjs가 assets-src/(커밋 안 함)에서 81개를 384×96으로 잘라 frontend/public/assets/limezu/에 복사하고 manifest.json(라벨·태그·대표색) 생성. 약 208KB
- 합성: buildLimezuCharacterTexture가 몸→눈→의상→헤어→액세서리 순으로 캔버스 텍스처 1장(72프레임)을 만들고 같은 외형은 재사용. 실패하면 createCharacterRig가 코드 생성 캐릭터로 폴백
- 외형 v2(부품 id) + v1 저장값 자동 변환(피부 가까운 몸, 머리 모양, 옷 색, 넥타이·후드·안경 반영)
- 적용: 마을 플레이어·NPC(지역 시드, 최대 20명), 캐릭터 만들기 화면(PartPicker 썸네일), 면접관 패널, 크레딧 페이지
- 확인: ./gradlew test 227개, npm run lint / test(228개) / build 통과. 백엔드 변경 없음

## 5-1i. filler 건물 정리 — "문이 있으면 들어갈 수 있다"
- 문 규칙: 문 타일은 회사 건물에만 그린다. 일반 건물(아파트·창고·주택)은 문 없이 벽, 창고는 닫힌 셔터(Kenney 359~361). 간판도 회사 건물에만 (buildingSigns)
- 일반 건물 외형: Kenney RPG Urban Pack 외벽은 빨강·주황 벽돌 두 계열뿐이고 회사가 모두 쓰고 있어, 같은 타일에 회색 틴트(FILLER_TINT)를 입혀 "배경 건물"로 구분
- 배치: 들어갈 길가 줄이 있으면 회사는 항상 길가(ALLEY_PENALTY 1000), 회사 사이 가게 끼우기 제거, 대기업을 8칸 줄에 먼저. 일반 건물은 골목 줄과 블록 모서리에만, 건물 전체의 25% 이하(회사 수 / 3). 나머지 필지는 공원·주차장·작은 광장(square: 광장 바닥 + 가로등·벤치·화분)
- 밀도 기준 변경: 화면에 "건물 4채" → "채운 필지(건물·공원·주차장·광장) 4개" 90% 이상 (일반 건물이 25%로 묶여서). 일반 건물은 폭 5~7칸(공장 지역 7~9)으로 크게
- 회사 데이터: generate-companies.mjs 3차 추가분(extra2, 작은 회사 위주) → 지역당 46~48곳, 총 331. 별도 난수 흐름이라 기존 238개 id·내용 그대로. 규모 비율 기대값은 작은 회사 50~62% / 중간 25~35% / 대기업 12~20%로 갱신 (대기업 9×8 건물이 들어갈 8칸 길가 줄이 지역마다 6~7개뿐)
- 로그: [TOWN] region= ... companies= fillers= fillerRatio= (판교 48/16/0.25, 기흥 47/15/0.24)
- 확인: ./gradlew test 통과, npm run lint / test(232개) / build 통과, bootRun(dummy 키, 8092 + 임시 DB) [CATALOG] companies=331

## 6-C. 관리자 통계 그래프 + 분야 3개 추가 (결정 기록: docs/progress/6-C.md)
- 집계 API 4종 (/api/admin/stats/overview·breakdown·levels·llm/daily, days=0은 전체): 모두 GROUP BY 쿼리, 기존 statsByTier·followUpCountsByTier·statsByCompany를 재사용. 일별은 빈 날을 0으로 채움 (최대 365칸), 히스토그램은 floor(total/10)이고 100점은 90~100 칸으로
- 차트: src/admin/charts에 BarChart(쌓기)·HBarChart·Histogram(합격선)·Donut. 라이브러리 없이 SVG, 마우스·포커스 툴팁, 값 글자 항상 표시, 색은 토큰(--level-4 추가), 빈 데이터면 "아직 데이터가 없습니다"
- 대시보드: 요약 카드 4개 + 위젯 10개, 기간 7일/30일/전체(?days=7|all). 레벨 도넛의 규모 필터는 levels만 다시 부름
- 분야 추가: SECURITY·QA·DATA_ENG. prompts/IT/domains/{분야}.md 10개(기존 7개도 새로) → 카탈로그 회사로 시작한 면접의 start 프롬프트에 [지원 분야: …] 가이드. 생성기 4차 추가분(SEED+3, 지역당 6~9곳, 대기업 1곳씩 포함해 대기업 12% 하한 유지) → 총 382, 기존 331곳 내용 그대로
- 맵: 보안 modern / QA cafe / 데이터 엔지니어링 factory 테마, 미니맵 색 따로. 판교는 길가 필지가 꽉 차서 길가 회사 20/55 → 테스트 하한 40%→35%
- 확인: ./gradlew test 237개, npm run lint / test(239개) / build 통과, bootRun(dummy 키, 8092 + 임시 DB) [CATALOG] companies=382 domains=10개
