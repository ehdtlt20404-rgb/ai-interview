import type { CompanyTier } from '../../api/types';
import type { CharacterAppearance } from './CharacterAppearance';

/** 면접관 역할 */
export const INTERVIEWER_ROLES = ['TECH', 'MANAGER', 'LEAD_EXEC', 'HR'] as const;
export type InterviewerRole = (typeof INTERVIEWER_ROLES)[number];

export interface PanelMember {
  /** 말풍선·이벤트에서 쓰는 화자 id ({tier}-{순서}) */
  id: string;
  role: InterviewerRole;
  /** 이름은 appearance.name (이름표) */
  appearance: CharacterAppearance;
}

/**
 * 회사 규모별 면접관 패널 (5-2 면접실용). 큰 회사일수록 인원이 많다.
 * 명세에 없는 피부색·헤어색·옷색은 같은 패널 안에서 겹치지 않게 정했다.
 */
type MemberSpec = Omit<PanelMember, 'id'>;

function panel(tier: CompanyTier, members: MemberSpec[]): readonly PanelMember[] {
  return members.map((m, i) => ({ id: `${tier.toLowerCase()}-${i + 1}`, ...m }));
}

export const INTERVIEWER_PANELS: Record<CompanyTier, readonly PanelMember[]> = {
  STARTUP: panel('STARTUP', [
    { role: 'LEAD_EXEC', appearance: { name: '박대표', skin: '#EFC093', hairStyle: 'short', hairColor: '#2B2118', outfit: '#F59E0B', accessory: 'hood' } },
    { role: 'TECH', appearance: { name: '한리드', skin: '#FAD9B8', hairStyle: 'short', hairColor: '#5A3A22', outfit: '#8B5CF6', accessory: 'glasses' } },
  ]),
  SME: panel('SME', [
    { role: 'MANAGER', appearance: { name: '김팀장', skin: '#FAD9B8', hairStyle: 'bob', hairColor: '#5A3A22', outfit: '#10B981', accessory: 'none' } },
    { role: 'TECH', appearance: { name: '오대리', skin: '#C98E5A', hairStyle: 'short', hairColor: '#2B2118', outfit: '#3B82F6', accessory: 'none' } },
  ]),
  SI: panel('SI', [
    { role: 'MANAGER', appearance: { name: '이PM', skin: '#EFC093', hairStyle: 'short', hairColor: '#8C8C8C', outfit: '#3B82F6', accessory: 'tie' } },
    { role: 'TECH', appearance: { name: '서팀장', skin: '#C98E5A', hairStyle: 'buzz', hairColor: '#2B2118', outfit: '#F3F4F6', accessory: 'none' } },
  ]),
  MID: panel('MID', [
    { role: 'TECH', appearance: { name: '최책임', skin: '#FAD9B8', hairStyle: 'short', hairColor: '#8C8C8C', outfit: '#8B5CF6', accessory: 'glasses' } },
    { role: 'MANAGER', appearance: { name: '윤팀장', skin: '#EFC093', hairStyle: 'bob', hairColor: '#A0522D', outfit: '#10B981', accessory: 'none' } },
    { role: 'HR', appearance: { name: '장매니저', skin: '#FAD9B8', hairStyle: 'long', hairColor: '#D6B370', outfit: '#EC4899', accessory: 'none' } },
  ]),
  LARGE: panel('LARGE', [
    { role: 'TECH', appearance: { name: '정책임', skin: '#C98E5A', hairStyle: 'short', hairColor: '#2B2118', outfit: '#3B82F6', accessory: 'glasses' } },
    { role: 'TECH', appearance: { name: '강선임', skin: '#FAD9B8', hairStyle: 'short', hairColor: '#5A3A22', outfit: '#F3F4F6', accessory: 'none' } },
    { role: 'LEAD_EXEC', appearance: { name: '문상무', skin: '#EFC093', hairStyle: 'short', hairColor: '#8C8C8C', outfit: '#1F2937', accessory: 'tie' } },
    { role: 'HR', appearance: { name: '배매니저', skin: '#FAD9B8', hairStyle: 'long', hairColor: '#2B2118', outfit: '#EF4444', accessory: 'none' } },
  ]),
};

/** 백엔드 InterviewService.ALLOWED_CATEGORIES와 같은 질문 카테고리 */
export const QUESTION_CATEGORIES = ['기술', '인성', '경험', '상황', 'AI활용'] as const;

/**
 * 카테고리 → 질문할 수 있는 역할. 앞 그룹부터 보고, 패널에 그 역할이 없으면 다음 그룹으로.
 * 어느 그룹도 맞지 않거나 규칙이 없는 카테고리(인성 등)는 패널 전원.
 */
export const CATEGORY_ROLE_RULES: Readonly<Record<string, readonly (readonly InterviewerRole[])[]>> = {
  기술: [['TECH'], ['MANAGER']],
  경험: [['MANAGER', 'LEAD_EXEC']],
  상황: [['MANAGER', 'LEAD_EXEC']],
  AI활용: [['TECH', 'MANAGER']],
};

/** 역할 규칙으로 고른 결과. matched가 false면 규칙이 없거나 맞는 역할이 없어 전원 */
export function findEligible(
  members: readonly PanelMember[],
  category: string,
): { members: PanelMember[]; matched: boolean } {
  for (const roles of CATEGORY_ROLE_RULES[category] ?? []) {
    const found = members.filter((m) => roles.includes(m.role));
    if (found.length > 0) {
      return { members: found, matched: true };
    }
  }
  return { members: [...members], matched: false };
}

/** 이 카테고리 질문을 할 수 있는 패널 구성원 (항상 1명 이상, 패널이 비어 있지 않다면) */
export function eligibleInterviewers(members: readonly PanelMember[], category: string): PanelMember[] {
  return findEligible(members, category).members;
}

/** 역할 한글 (명패) */
export const ROLE_LABEL: Record<InterviewerRole, string> = {
  TECH: '실무',
  MANAGER: '팀장',
  LEAD_EXEC: '임원',
  HR: '인사',
};
