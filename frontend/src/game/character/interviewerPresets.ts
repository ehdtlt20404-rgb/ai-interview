import type { CompanyTier } from '../../api/types';
import type { CharacterAppearance } from './CharacterAppearance';

export interface InterviewerPreset {
  tier: CompanyTier;
  /** 이름표 겸 면접관 이름 */
  appearance: CharacterAppearance;
}

/**
 * 회사 규모별 면접관 외형 (5-2 면접실 NPC용).
 * 소품은 1개만 고를 수 있어 정상무는 넥타이만 (안경 없음), 정장 색 #1F2937.
 */
export const INTERVIEWER_PRESETS: Record<CompanyTier, InterviewerPreset> = {
  STARTUP: {
    tier: 'STARTUP',
    appearance: { name: '박대표', skin: '#EFC093', hairStyle: 'short', hairColor: '#2B2118', outfit: '#F59E0B', accessory: 'hood' },
  },
  SME: {
    tier: 'SME',
    appearance: { name: '김팀장', skin: '#FAD9B8', hairStyle: 'bob', hairColor: '#5A3A22', outfit: '#10B981', accessory: 'none' },
  },
  SI: {
    tier: 'SI',
    appearance: { name: '이부장', skin: '#C98E5A', hairStyle: 'buzz', hairColor: '#2B2118', outfit: '#3B82F6', accessory: 'tie' },
  },
  MID: {
    tier: 'MID',
    appearance: { name: '최실장', skin: '#FAD9B8', hairStyle: 'short', hairColor: '#8C8C8C', outfit: '#8B5CF6', accessory: 'glasses' },
  },
  LARGE: {
    tier: 'LARGE',
    appearance: { name: '정상무', skin: '#EFC093', hairStyle: 'long', hairColor: '#2B2118', outfit: '#1F2937', accessory: 'tie' },
  },
};
