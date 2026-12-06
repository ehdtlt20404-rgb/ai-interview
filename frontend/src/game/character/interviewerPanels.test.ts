import { describe, expect, it } from 'vitest';

import { COMPANY_TIERS } from '../../api/types';
import { isValidAppearanceV2, limezuTextureKey } from './limezu/appearanceV2';
import { lzPart } from './limezu/manifest';
import {
  INTERVIEWER_PANELS,
  QUESTION_CATEGORIES,
  eligibleInterviewers,
  type PanelMember,
} from './interviewerPanels';

const names = (members: readonly PanelMember[]) => members.map((m) => m.appearance.name);

describe('interviewerPanels', () => {
  it('everyTierHasPanelWithExpectedSize', () => {
    const sizes = Object.fromEntries(COMPANY_TIERS.map((t) => [t, INTERVIEWER_PANELS[t].length]));
    expect(sizes).toEqual({ STARTUP: 2, SME: 2, SI: 2, MID: 3, LARGE: 4 });
    const spec = Object.fromEntries(COMPANY_TIERS.map((t) => [t, INTERVIEWER_PANELS[t].map((m) => `${m.appearance.name}·${m.role}`)]));
    expect(spec).toEqual({
      STARTUP: ['박대표·LEAD_EXEC', '한리드·TECH'],
      SME: ['김팀장·MANAGER', '오대리·TECH'],
      SI: ['이PM·MANAGER', '서팀장·TECH'],
      MID: ['최책임·TECH', '윤팀장·MANAGER', '장매니저·HR'],
      LARGE: ['정책임·TECH', '강선임·TECH', '문상무·LEAD_EXEC', '배매니저·HR'],
    });
  });

  it('interviewerPanelsHaveDistinctLooks', () => {
    const tags = (id: string | null) => (id ? (lzPart(id)?.tags ?? []) : []);
    const tech: PanelMember[] = [];
    for (const tier of COMPANY_TIERS) {
      const panel = INTERVIEWER_PANELS[tier];
      for (const m of panel) {
        const a = m.appearance;
        expect(isValidAppearanceV2(a), a.name).toBe(true);
        expect(tags(a.body), a.name).toContain('realistic');
        const outfit = tags(a.outfit);
        if (m.role === 'LEAD_EXEC') expect(outfit, a.name).toEqual(expect.arrayContaining(['suit', 'tie']));
        if (m.role === 'TECH') expect(outfit.includes('shirt') || outfit.includes('hoodie'), a.name).toBe(true);
        if (m.role === 'MANAGER') expect(outfit, a.name).toContain('shirt');
        if (m.role === 'HR') {
          expect(outfit, a.name).toContain('casual');
          expect(outfit, a.name).not.toContain('hoodie');
        }
        if (m.role !== 'TECH') expect(tags(a.accessory), a.name).not.toContain('glasses');
        if (m.role === 'TECH') tech.push(m);
      }
      // 같은 패널 안에서는 이름·외형(텍스처)·의상이 겹치지 않는다
      expect(new Set(names(panel)).size).toBe(panel.length);
      expect(new Set(panel.map((m) => limezuTextureKey(m.appearance))).size, tier).toBe(panel.length);
      expect(new Set(panel.map((m) => m.appearance.outfit)).size, tier).toBe(panel.length);
    }
    // TECH 안경 50%
    const glasses = tech.filter((m) => tags(m.appearance.accessory).includes('glasses')).length;
    expect(glasses).toBe(tech.length / 2);
  });

  it('everyCategoryHasAtLeastOneEligibleInterviewer', () => {
    for (const tier of COMPANY_TIERS) {
      for (const category of [...QUESTION_CATEGORIES, '알수없음', '']) {
        expect(eligibleInterviewers(INTERVIEWER_PANELS[tier], category).length, `${tier} ${category}`).toBeGreaterThan(0);
      }
    }
    const P = INTERVIEWER_PANELS;
    // 기술: TECH
    expect(names(eligibleInterviewers(P.SME, '기술'))).toEqual(['오대리']);
    expect(names(eligibleInterviewers(P.LARGE, '기술'))).toEqual(['정책임', '강선임']);
    // 경험·상황: MANAGER, LEAD_EXEC
    expect(names(eligibleInterviewers(P.STARTUP, '경험'))).toEqual(['박대표']);
    expect(names(eligibleInterviewers(P.MID, '상황'))).toEqual(['윤팀장']);
    expect(names(eligibleInterviewers(P.LARGE, '경험'))).toEqual(['문상무']);
    // AI활용: TECH, MANAGER
    expect(names(eligibleInterviewers(P.MID, 'AI활용'))).toEqual(['최책임', '윤팀장']);
    expect(names(eligibleInterviewers(P.STARTUP, 'AI활용'))).toEqual(['한리드']);
    // 그 외·매칭 없음: 전원
    expect(names(eligibleInterviewers(P.MID, '인성'))).toEqual(['최책임', '윤팀장', '장매니저']);
    expect(names(eligibleInterviewers(P.SI, '알수없음'))).toEqual(['이PM', '서팀장']);
  });

  it('fallsBackWhenPreferredRoleMissing', () => {
    const byName = (name: string) => INTERVIEWER_PANELS.MID.find((m) => m.appearance.name === name)!;
    const manager = byName('윤팀장');
    const hr = byName('장매니저');
    // 기술인데 TECH가 없으면 MANAGER
    expect(names(eligibleInterviewers([manager, hr], '기술'))).toEqual(['윤팀장']);
    // 기술인데 TECH·MANAGER 둘 다 없으면 전원
    expect(names(eligibleInterviewers([hr], '기술'))).toEqual(['장매니저']);
    // 경험인데 MANAGER·LEAD_EXEC가 없으면 전원
    expect(names(eligibleInterviewers(INTERVIEWER_PANELS.LARGE.filter((m) => m.role !== 'LEAD_EXEC'), '경험'))).toEqual([
      '정책임',
      '강선임',
      '배매니저',
    ]);
  });
});
