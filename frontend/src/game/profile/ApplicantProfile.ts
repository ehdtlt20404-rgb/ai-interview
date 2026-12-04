import { LIMITS, type CreateInterviewRequest } from '../../api/types';

/**
 * 지원자 정보(이력서). 면접 생성 요청 DTO(CreateInterviewRequest)에서 가져오고, 회사 규모·회사명은 건물이 정하므로 뺀다.
 * jobFamily·type은 화면에 없는 고정값. DTO에서 선택(nullable)인 includeAiQuestion·resume은 폼에서 항상 값이 있으므로 좁힌다.
 */
export type ApplicantProfile = Pick<CreateInterviewRequest, 'career' | 'role' | 'skills' | 'level' | 'count'> & {
  includeAiQuestion: NonNullable<CreateInterviewRequest['includeAiQuestion']>;
  resume: NonNullable<CreateInterviewRequest['resume']>;
};

export type ApplicantErrors = Partial<Record<keyof ApplicantProfile, string>>;

export const DEFAULT_APPLICANT: ApplicantProfile = {
  career: 'NEW',
  skills: [],
  role: '백엔드 개발자',
  level: 'NORMAL',
  count: 5,
  includeAiQuestion: true,
  resume: '',
};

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

/** 백엔드 InterviewContext 검증과 같은 제한 (직무 50자, 이력 요약 2000자, 스택 1~10개·각 30자, 질문 수 3~10) */
export function validateApplicant(v: ApplicantProfile): ApplicantErrors {
  const errors: ApplicantErrors = {};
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
  if (!Number.isInteger(v.count) || v.count < LIMITS.countMin || v.count > LIMITS.countMax) {
    errors.count = `질문 수는 ${LIMITS.countMin}~${LIMITS.countMax} 사이로 입력하세요`;
  }
  if (v.resume.length > LIMITS.resumeMax) {
    errors.resume = `이력 요약은 ${LIMITS.resumeMax}자 이하로 입력하세요`;
  }
  return errors;
}
