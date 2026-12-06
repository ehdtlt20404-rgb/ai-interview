import type { CompanyTier } from '../../api/types';
import type { CharacterAppearanceV2 } from './limezu/appearanceV2';

/** 면접관 역할 */
export const INTERVIEWER_ROLES = ['TECH', 'MANAGER', 'LEAD_EXEC', 'HR'] as const;
export type InterviewerRole = (typeof INTERVIEWER_ROLES)[number];

export interface PanelMember {
  /** 말풍선·이벤트에서 쓰는 화자 id ({tier}-{순서}) */
  id: string;
  role: InterviewerRole;
  /** 이름은 appearance.name (이름표) */
  appearance: CharacterAppearanceV2;
}

/**
 * 회사 규모별 면접관 패널 (5-2 면접실용). 큰 회사일수록 인원이 많다.
 * LimeZu 부품 (6-B): LEAD_EXEC 정장+넥타이, TECH 셔츠 또는 후드(안경은 TECH의 절반), MANAGER 셔츠, HR 단정한 캐주얼.
 * 같은 패널 안에서는 의상이 겹치지 않는다.
 */
type MemberSpec = Omit<PanelMember, 'id'>;

function panel(tier: CompanyTier, members: MemberSpec[]): readonly PanelMember[] {
  return members.map((m, i) => ({ id: `${tier.toLowerCase()}-${i + 1}`, ...m }));
}

export const INTERVIEWER_PANELS: Record<CompanyTier, readonly PanelMember[]> = {
  STARTUP: panel('STARTUP', [
    { role: 'LEAD_EXEC', appearance: { version: 2, name: '박대표', body: 'body-03', eyes: 'eyes-01', outfit: 'outfit-06-01', hair: 'hair-01-04', accessory: null } },
    { role: 'TECH', appearance: { version: 2, name: '한리드', body: 'body-02', eyes: 'eyes-02', outfit: 'outfit-21-01', hair: 'hair-19-03', accessory: 'glasses-01' } },
  ]),
  SME: panel('SME', [
    { role: 'MANAGER', appearance: { version: 2, name: '김팀장', body: 'body-02', eyes: 'eyes-03', outfit: 'outfit-17-01', hair: 'hair-18-04', accessory: null } },
    { role: 'TECH', appearance: { version: 2, name: '오대리', body: 'body-04', eyes: 'eyes-01', outfit: 'outfit-20-01', hair: 'hair-02-03', accessory: null } },
  ]),
  SI: panel('SI', [
    { role: 'MANAGER', appearance: { version: 2, name: '이PM', body: 'body-03', eyes: 'eyes-04', outfit: 'outfit-28-01', hair: 'hair-20-05', accessory: null } },
    { role: 'TECH', appearance: { version: 2, name: '서팀장', body: 'body-04', eyes: 'eyes-02', outfit: 'outfit-12-01', hair: 'hair-20-04', accessory: null } },
  ]),
  MID: panel('MID', [
    { role: 'TECH', appearance: { version: 2, name: '최책임', body: 'body-02', eyes: 'eyes-05', outfit: 'outfit-17-01', hair: 'hair-25-04', accessory: 'glasses-02' } },
    { role: 'MANAGER', appearance: { version: 2, name: '윤팀장', body: 'body-03', eyes: 'eyes-03', outfit: 'outfit-12-01', hair: 'hair-04-02', accessory: null } },
    { role: 'HR', appearance: { version: 2, name: '장매니저', body: 'body-02', eyes: 'eyes-06', outfit: 'outfit-14-01', hair: 'hair-15-03', accessory: null } },
  ]),
  LARGE: panel('LARGE', [
    { role: 'TECH', appearance: { version: 2, name: '정책임', body: 'body-04', eyes: 'eyes-01', outfit: 'outfit-12-01', hair: 'hair-12-07', accessory: 'glasses-03' } },
    { role: 'TECH', appearance: { version: 2, name: '강선임', body: 'body-02', eyes: 'eyes-02', outfit: 'outfit-21-02', hair: 'hair-17-04', accessory: null } },
    { role: 'LEAD_EXEC', appearance: { version: 2, name: '문상무', body: 'body-03', eyes: 'eyes-04', outfit: 'outfit-06-02', hair: 'hair-26-06', accessory: null } },
    { role: 'HR', appearance: { version: 2, name: '배매니저', body: 'body-02', eyes: 'eyes-05', outfit: 'outfit-07-01', hair: 'hair-09-04', accessory: null } },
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
