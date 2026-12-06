import type { CompanyTier } from '../../api/types';
import type { CharacterAppearanceV2 } from './limezu/appearanceV2';

export interface InterviewerPreset {
  tier: CompanyTier;
  /** 이름표 겸 면접관 이름 */
  appearance: CharacterAppearanceV2;
}

/** 회사 규모별 대표 면접관 외형 (LimeZu 부품, 6-B에서 v2로) */
export const INTERVIEWER_PRESETS: Record<CompanyTier, InterviewerPreset> = {
  STARTUP: { tier: 'STARTUP', appearance: { version: 2, name: '박대표', body: 'body-03', eyes: 'eyes-01', outfit: 'outfit-21-01', hair: 'hair-01-04', accessory: null } },
  SME: { tier: 'SME', appearance: { version: 2, name: '김팀장', body: 'body-02', eyes: 'eyes-03', outfit: 'outfit-17-01', hair: 'hair-18-04', accessory: null } },
  SI: { tier: 'SI', appearance: { version: 2, name: '이부장', body: 'body-04', eyes: 'eyes-02', outfit: 'outfit-28-01', hair: 'hair-20-04', accessory: null } },
  MID: { tier: 'MID', appearance: { version: 2, name: '최실장', body: 'body-02', eyes: 'eyes-05', outfit: 'outfit-12-01', hair: 'hair-26-06', accessory: 'glasses-02' } },
  LARGE: { tier: 'LARGE', appearance: { version: 2, name: '정상무', body: 'body-03', eyes: 'eyes-04', outfit: 'outfit-06-02', hair: 'hair-15-04', accessory: null } },
};
