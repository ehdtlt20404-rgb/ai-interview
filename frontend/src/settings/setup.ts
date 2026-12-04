import {
  CAREERS,
  COMPANY_TIERS,
  LEVELS,
  LIMITS,
  type Career,
  type CompanyTier,
  type CreateInterviewRequest,
  type Level,
} from '../api/types';

/** 설정 화면 입력값. companyTier는 사용자가 고르기 전까지 null */
export interface SetupValues {
  companyTier: CompanyTier | null;
  career: Career;
  skills: string[];
  role: string;
  companyName: string;
  level: Level;
  count: number;
  includeAiQuestion: boolean;
  resume: string;
}

export const DEFAULT_SETUP: SetupValues = {
  companyTier: null,
  career: 'NEW',
  skills: [],
  role: '백엔드 개발자',
  companyName: '',
  level: 'NORMAL',
  count: 5,
  includeAiQuestion: true,
  resume: '',
};

export const RECOMMENDED_SKILLS = [
  'Java',
  'Spring Boot',
  'Spring MVC',
  'JSP',
  'MyBatis',
  'JPA',
  'Oracle',
  'MySQL',
  'React',
  'Redis',
] as const;

export type SetupErrors = Partial<Record<keyof SetupValues, string>>;

/** 기술 스택 1개 추가 가능 여부. 가능하면 null, 아니면 사유 */
export function validateSkill(skill: string, existing: readonly string[]): string | null {
  const s = skill.trim();
  if (!s) {
    return '기술 이름을 입력하세요';
  }
  if (s.length > LIMITS.skillMax) {
    return `기술 이름은 ${LIMITS.skillMax}자 이하로 입력하세요`;
  }
  if (existing.some((e) => e.toLowerCase() === s.toLowerCase())) {
    return '이미 추가한 기술입니다';
  }
  if (existing.length >= LIMITS.skillsMax) {
    return `기술 스택은 최대 ${LIMITS.skillsMax}개까지 추가할 수 있습니다`;
  }
  return null;
}

/** 백엔드 InterviewContext 검증과 같은 규칙 */
export function validateSetup(v: SetupValues): SetupErrors {
  const errors: SetupErrors = {};
  if (v.companyTier === null) {
    errors.companyTier = '회사 규모를 선택하세요';
  }
  if (v.skills.length < LIMITS.skillsMin) {
    errors.skills = `기술 스택을 ${LIMITS.skillsMin}개 이상 추가하세요`;
  } else if (v.skills.length > LIMITS.skillsMax) {
    errors.skills = `기술 스택은 최대 ${LIMITS.skillsMax}개입니다`;
  } else if (v.skills.some((s) => !s.trim() || s.trim().length > LIMITS.skillMax)) {
    errors.skills = `기술 이름은 1~${LIMITS.skillMax}자여야 합니다`;
  }
  const role = v.role.trim();
  if (!role) {
    errors.role = '직무를 입력하세요';
  } else if (role.length > LIMITS.roleMax) {
    errors.role = `직무는 ${LIMITS.roleMax}자 이하로 입력하세요`;
  }
  if (v.companyName.trim().length > LIMITS.companyNameMax) {
    errors.companyName = `회사명은 ${LIMITS.companyNameMax}자 이하로 입력하세요`;
  }
  if (!Number.isInteger(v.count) || v.count < LIMITS.countMin || v.count > LIMITS.countMax) {
    errors.count = `질문 수는 ${LIMITS.countMin}~${LIMITS.countMax} 사이로 입력하세요`;
  }
  if (v.resume.length > LIMITS.resumeMax) {
    errors.resume = `이력 요약은 ${LIMITS.resumeMax}자 이하로 입력하세요`;
  }
  return errors;
}

/** 검증을 통과한 값만 넘긴다. 면접 유형은 설정 화면에 없으므로 혼합(MIX)으로 고정 */
export function toCreateRequest(v: SetupValues): CreateInterviewRequest {
  if (v.companyTier === null) {
    throw new Error('companyTier is required');
  }
  const companyName = v.companyName.trim();
  const resume = v.resume.trim();
  return {
    role: v.role.trim(),
    jobFamily: 'IT',
    companyTier: v.companyTier,
    career: v.career,
    type: 'MIX',
    level: v.level,
    count: v.count,
    skills: v.skills.map((s) => s.trim()),
    companyName: companyName || null,
    includeAiQuestion: v.includeAiQuestion,
    resume: resume || null,
  };
}

// ===== localStorage =====

export const SETUP_STORAGE_KEY = 'ai-interview:setup:v1';

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/** 저장된 값을 항목별로 검사해서 복원한다. 깨진 값은 기본값으로 */
export function loadSetup(): SetupValues {
  let raw: unknown;
  try {
    const text = window.localStorage.getItem(SETUP_STORAGE_KEY);
    raw = text ? JSON.parse(text) : null;
  } catch {
    raw = null;
  }
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_SETUP };
  }
  const r = raw as Record<string, unknown>;
  const skills = Array.isArray(r.skills)
    ? r.skills.filter((s): s is string => typeof s === 'string').slice(0, LIMITS.skillsMax)
    : DEFAULT_SETUP.skills;
  return {
    companyTier: (COMPANY_TIERS as readonly unknown[]).includes(r.companyTier) ? (r.companyTier as CompanyTier) : null,
    career: pick(r.career, CAREERS, DEFAULT_SETUP.career),
    skills,
    role: str(r.role, DEFAULT_SETUP.role),
    companyName: str(r.companyName, DEFAULT_SETUP.companyName),
    level: pick(r.level, LEVELS, DEFAULT_SETUP.level),
    count: typeof r.count === 'number' && Number.isInteger(r.count) ? r.count : DEFAULT_SETUP.count,
    includeAiQuestion: typeof r.includeAiQuestion === 'boolean' ? r.includeAiQuestion : DEFAULT_SETUP.includeAiQuestion,
    resume: str(r.resume, DEFAULT_SETUP.resume),
  };
}

/** 저장 실패(사생활 모드, 용량 초과 등)는 무시한다 */
export function saveSetup(v: SetupValues): void {
  try {
    window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(v));
  } catch {
    // 설정 복원은 편의 기능이므로 실패해도 진행
  }
}

/** 지난 면접 설정으로 설정 화면 값을 만든다. 이력 요약은 상세 응답에 없으므로 마지막 저장값을 유지 */
export function setupFromContext(ctx: {
  companyTier: CompanyTier;
  career: Career;
  skills: string[];
  role: string;
  companyName: string | null;
  level: Level;
  count: number;
  includeAiQuestion: boolean;
}): SetupValues {
  return {
    companyTier: ctx.companyTier,
    career: ctx.career,
    skills: [...ctx.skills],
    role: ctx.role,
    companyName: ctx.companyName ?? '',
    level: ctx.level,
    count: ctx.count,
    includeAiQuestion: ctx.includeAiQuestion,
    resume: loadSetup().resume,
  };
}
