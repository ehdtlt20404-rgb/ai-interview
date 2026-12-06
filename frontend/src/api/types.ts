/**
 * 백엔드 DTO와 1:1로 맞춘 API 타입. enum 라벨은 백엔드 label()과 같은 값이다.
 * 백엔드 DTO가 바뀌면 이 파일도 같이 고친다.
 */

// ===== enum (com.aiJob.ai_interview.dto / domain) =====

export const COMPANY_TIERS = ['STARTUP', 'SME', 'SI', 'MID', 'LARGE'] as const;
export type CompanyTier = (typeof COMPANY_TIERS)[number];
export const COMPANY_TIER_LABEL: Record<CompanyTier, string> = {
  STARTUP: '스타트업',
  SME: '중소기업',
  SI: 'SI/SM',
  MID: '중견기업',
  LARGE: '대기업·IT대기업',
};

/** 회사 분야 (CompanyDomain). 마을 지구 구분 기준 */
export const COMPANY_DOMAINS = [
  'WEB_BACKEND',
  'WEB_FRONTEND',
  'DATA_AI',
  'EMBEDDED',
  'GAME',
  'MOBILE',
  'INFRA',
  'SECURITY',
  'QA',
  'DATA_ENG',
] as const;
export type CompanyDomain = (typeof COMPANY_DOMAINS)[number];
export const COMPANY_DOMAIN_LABEL: Record<CompanyDomain, string> = {
  WEB_BACKEND: '웹 백엔드',
  WEB_FRONTEND: '웹 프론트엔드',
  DATA_AI: '데이터·AI',
  EMBEDDED: '임베디드·시스템',
  GAME: '게임',
  MOBILE: '모바일',
  INFRA: '인프라·DevOps',
  SECURITY: '보안',
  QA: 'QA·테스트',
  DATA_ENG: '데이터 엔지니어링',
};

export const CAREERS = ['NEW', 'Y1_3', 'Y3_5', 'Y5_10', 'Y10_PLUS'] as const;
export type Career = (typeof CAREERS)[number];
export const CAREER_LABEL: Record<Career, string> = {
  NEW: '신입',
  Y1_3: '1~3년차',
  Y3_5: '3~5년차',
  Y5_10: '5~10년차',
  Y10_PLUS: '10년차 이상',
};

export const LEVELS = ['NORMAL', 'STRICT', 'PRESSURE'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = {
  NORMAL: '일반',
  STRICT: '엄격',
  PRESSURE: '압박',
};

export const INTERVIEW_TYPES = ['MIX', 'TECH', 'PERSONA'] as const;
export type InterviewType = (typeof INTERVIEW_TYPES)[number];
export const INTERVIEW_TYPE_LABEL: Record<InterviewType, string> = {
  MIX: '혼합(기술+인성)',
  TECH: '기술 면접',
  PERSONA: '인성 면접',
};

export const JOB_FAMILIES = ['IT'] as const;
export type JobFamily = (typeof JOB_FAMILIES)[number];
export const JOB_FAMILY_LABEL: Record<JobFamily, string> = {
  IT: 'IT 개발',
};

export type InterviewStatus = 'IN_PROGRESS' | 'EVALUATING' | 'FINISHED' | 'FAILED';

export const ANSWER_LEVELS = ['L0', 'L1', 'L2', 'L3', 'L4'] as const;
export type AnswerLevel = (typeof ANSWER_LEVELS)[number];

// ===== 요청 제한 (InterviewContext / SubmitAnswerRequest 검증과 동일) =====

export const LIMITS = {
  roleMax: 50,
  companyNameMax: 30,
  skillsMin: 1,
  skillsMax: 10,
  skillMax: 30,
  countMin: 3,
  countMax: 10,
  resumeMax: 2000,
  answerMax: 2000,
} as const;

// ===== POST /api/interviews =====

/** InterviewContext */
export interface CreateInterviewRequest {
  role: string;
  jobFamily?: JobFamily | null;
  companyTier: CompanyTier;
  career: Career;
  type: InterviewType;
  level: Level;
  count: number;
  skills: string[];
  companyName?: string | null;
  includeAiQuestion?: boolean | null;
  resume?: string | null;
  /** 회사 카탈로그 id. 있으면 서버가 tier·회사명·채용공고를 카탈로그에서 정한다 */
  companyId?: string | null;
}

/** Question */
export interface Question {
  id: string;
  category: string;
  question: string;
  intent: string;
}

/** CreateInterviewResponse */
export interface CreateInterviewResponse {
  interviewId: string;
  questions: Question[];
}

// ===== POST /api/interviews/{id}/answers =====

/** SubmitAnswerRequest */
export interface SubmitAnswerRequest {
  questionId: string;
  answer: string;
}

/** FollowUp */
export interface FollowUp {
  id: string;
  question: string;
  intent: string;
}

/** SubmitAnswerResponse */
export interface SubmitAnswerResponse {
  saved: boolean;
  followUp: FollowUp | null;
}

// ===== POST /api/interviews/{id}/finish =====

/** ItemEvaluation */
export interface ItemEvaluation {
  score: number;
  feedback: string;
  better: string;
}

/** FinishResponse */
export interface FinishResponse {
  total: number;
  pass: boolean;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  items: ItemEvaluation[];
}

// ===== GET /api/admin/interviews =====

/** InterviewSummary */
export interface InterviewSummary {
  id: string;
  companyTier: CompanyTier;
  companyName: string | null;
  career: Career;
  role: string;
  status: InterviewStatus;
  total: number | null;
  pass: boolean | null;
  createdAt: string;
  companyId?: string | null;
  domain?: CompanyDomain | null;
  regionId?: string | null;
}

/** PageResponse */
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

// ===== GET /api/interviews/{id} =====

/** InterviewDetail.Context */
export interface InterviewDetailContext {
  role: string;
  jobFamily: JobFamily;
  companyTier: CompanyTier;
  skills: string[];
  companyName: string | null;
  career: Career;
  type: InterviewType;
  level: Level;
  count: number;
  includeAiQuestion: boolean;
  companyId?: string | null;
  domain?: CompanyDomain | null;
}

/** InterviewDetail.QuestionDetail */
export interface QuestionDetail {
  id: string;
  seq: number;
  category: string;
  question: string;
  intent: string | null;
  follow: boolean;
  parentId: string | null;
  answer: string | null;
  answeredAt: string | null;
  answerLevel: AnswerLevel | null;
  answerGap: string | null;
  score: number | null;
  feedback: string | null;
  better: string | null;
}

/** InterviewDetail.Result */
export interface InterviewResult {
  total: number;
  pass: boolean;
  summary: string;
  strengths: string[];
  weaknesses: string[];
}

/** InterviewDetail */
export interface InterviewDetail {
  id: string;
  status: InterviewStatus;
  createdAt: string;
  finishedAt: string | null;
  /** 합격 기준 총점 (백엔드 설정 interview.pass-score) */
  passScore: number;
  context: InterviewDetailContext;
  questions: QuestionDetail[];
  result: InterviewResult | null;
}

// ===== GET /api/stats/* =====

/** LlmStats.Row */
export interface LlmStatsRow {
  date: string;
  op: string;
  calls: number;
  inTok: number;
  outTok: number;
  avgMs: number;
  failures: number;
  truncated: number;
}

/** LlmStats */
export interface LlmStats {
  days: number;
  from: string;
  rows: LlmStatsRow[];
}

/** InterviewStats.GroupStat: 지역·분야별 (카탈로그 회사로 본 면접만) */
export interface GroupStat {
  /** 지역 id 또는 분야 enum 이름 */
  key: string;
  label: string;
  interviews: number;
  finished: number;
  avgTotal: number | null;
  passRate: number | null;
}

// ===== 관리자 대시보드 (6-C). days: 0 = 전체 =====

/** GET /api/admin/stats/overview */
export interface StatsOverview {
  days: number;
  from: string;
  total: number;
  finished: number;
  avgTotal: number | null;
  passRate: number | null;
  passScore: number;
  /** 10칸, 마지막은 90~100 */
  histogram: { from: number; to: number; count: number }[];
  /** from~오늘 하루씩 (빈 날 0) */
  daily: { date: string; finished: number; inProgress: number }[];
}

/** GET /api/admin/stats/breakdown (tiers.key = CompanyTier) */
export interface StatsBreakdown {
  days: number;
  from: string;
  tiers: GroupStat[];
  regions: GroupStat[];
  domains: GroupStat[];
}

/** GET /api/admin/stats/levels */
export interface StatsLevels {
  days: number;
  from: string;
  tier: CompanyTier | null;
  classified: number;
  levels: { level: AnswerLevel; count: number; ratio: number }[];
  followUps: { tier: CompanyTier; interviews: number; followUps: number; avgFollowUps: number }[];
}

/** GET /api/admin/stats/llm/daily */
export interface LlmDaily {
  days: number;
  from: string;
  daily: { date: string; calls: number; inTok: number; outTok: number }[];
  ops: { op: string; calls: number; avgMs: number; failures: number; truncated: number; failureRate: number; truncatedRate: number }[];
}

// ===== 에러 =====

/** ErrorResponse */
export interface ErrorResponse {
  code: string;
  message: string;
}

/** 백엔드 에러 code (GlobalExceptionHandler) + 클라이언트 전용 code */
export type ErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'INTERVIEW_NOT_FOUND'
  | 'QUESTION_NOT_FOUND'
  | 'ALREADY_ANSWERED'
  | 'INTERVIEW_NOT_IN_PROGRESS'
  | 'INTERVIEW_INCOMPLETE'
  | 'INTERVIEW_ALREADY_FINISHED'
  | 'INTERVIEW_NOT_FINISHED'
  | 'CONCURRENT_UPDATE'
  | 'LLM_PARSE_ERROR'
  | 'LLM_API_ERROR'
  | 'LLM_RATE_LIMITED'
  | 'INTERNAL_ERROR'
  /** 관리자: 로그인 필요 / 권한·CSRF 거부 / 로그인 실패(아이디·비밀번호 구분 없음) / 실패 5회로 잠시 차단 */
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_CREDENTIALS'
  | 'TOO_MANY_ATTEMPTS'
  /** 클라이언트 전용: fetch 자체 실패 (오프라인, 개발 서버 꺼짐) */
  | 'NETWORK_ERROR'
  /** 클라이언트 전용: 502/503/504인데 ErrorResponse가 아님 (Vite 프록시가 백엔드에 연결 못 함) */
  | 'BACKEND_DOWN'
  /** 클라이언트 전용: 그 외 {code, message} 형식이 아닌 에러 응답 */
  | 'UNKNOWN_ERROR';

export const INTERVIEW_STATUS_LABEL: Record<InterviewStatus, string> = {
  IN_PROGRESS: '진행 중',
  EVALUATING: '평가 중',
  FINISHED: '완료',
  FAILED: '평가 실패',
};

// ===== GET /api/companies =====

/** CompanyResponse (채용공고 카드) */
export interface Company {
  id: string;
  name: string;
  domain: CompanyDomain;
  domainLabel: string;
  tier: CompanyTier;
  tierLabel: string;
  role: string;
  requiredSkills: string[];
  requirements: string[];
  preferred: string[];
  description: string;
  /** 소속 지역 (5-1g) */
  regionId: string;
}

// ===== GET /api/regions =====

/** RegionResponse (월드맵 지역 카드) */
export interface Region {
  id: string;
  name: string;
  description: string;
  /** 특화 분야 (비중 큰 순) */
  specialty: CompanyDomain[];
  specialtyLabels: string[];
  /** 지역 마을 배치 시드 */
  mapSeed: number;
  /** 월드맵 핀 위치 (%) */
  pin: { x: number; y: number };
  /** 지역 중심 경위도 (월드맵 지역 영역) */
  center: { lon: number; lat: number };
  companyCount: number;
  /** 규모 5개 모두 (0 포함, 작은 회사부터) */
  tierCounts: Array<{ tier: CompanyTier; label: string; count: number }>;
  /** 있는 분야만, 많은 순 */
  domainCounts: Array<{ domain: CompanyDomain; label: string; count: number }>;
}
