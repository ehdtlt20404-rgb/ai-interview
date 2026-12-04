import { describe, expect, it } from 'vitest';

import { COMPANY_TIERS } from '../../api/types';
import { isValidAppearance } from './CharacterAppearance';
import { textureKeyOf } from './frames';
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

    const spec = Object.fromEntries(
      COMPANY_TIERS.map((t) => [
        t,
        INTERVIEWER_PANELS[t].map((m) => [m.appearance.name, m.role, m.appearance.hairStyle, m.appearance.accessory].join('·')),
      ]),
    );
    expect(spec).toEqual({
      STARTUP: ['박대표·LEAD_EXEC·short·hood', '한리드·TECH·short·glasses'],
      SME: ['김팀장·MANAGER·bob·none', '오대리·TECH·short·none'],
      SI: ['이PM·MANAGER·short·tie', '서팀장·TECH·buzz·none'],
      MID: ['최책임·TECH·short·glasses', '윤팀장·MANAGER·bob·none', '장매니저·HR·long·none'],
      LARGE: ['정책임·TECH·short·glasses', '강선임·TECH·short·none', '문상무·LEAD_EXEC·short·tie', '배매니저·HR·long·none'],
    });
    expect(INTERVIEWER_PANELS.LARGE[2]!.appearance.outfit).toBe('#1F2937');

    for (const tier of COMPANY_TIERS) {
      const panel = INTERVIEWER_PANELS[tier];
      for (const m of panel) {
        expect(isValidAppearance(m.appearance), m.appearance.name).toBe(true);
      }
      // 같은 패널 안에서는 이름·외형이 겹치지 않는다
      expect(new Set(names(panel)).size).toBe(panel.length);
      expect(new Set(panel.map((m) => textureKeyOf(m.appearance))).size).toBe(panel.length);
    }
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
