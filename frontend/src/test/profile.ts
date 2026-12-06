import { PROFILE_STORAGE_KEY, type StoredProfile } from '../game/profile/profileStorage';

export const SAMPLE_PROFILE: StoredProfile = {
  appearance: {
    version: 2,
    name: '동이',
    body: 'body-03',
    eyes: 'eyes-02',
    outfit: 'outfit-04-01',
    hair: 'hair-04-04',
    accessory: 'glasses-01',
  },
  applicant: {
    career: 'Y1_3',
    skills: ['Java', 'Spring Boot'],
    role: '서버 개발자',
    level: 'STRICT',
    count: 4,
    includeAiQuestion: false,
    resume: '쇼핑몰 주문 API 개발',
  },
  lastRegionId: null,
};

/** 6-B 이전(v1, 색 팔레트) 저장 모양 — 마이그레이션 테스트용 */
export const SAMPLE_V1_PROFILE = {
  ...SAMPLE_PROFILE,
  appearance: { name: '동이', skin: '#EFC093', hairStyle: 'bob', hairColor: '#5A3A22', outfit: '#10B981', accessory: 'glasses' },
};

export function storeProfile(profile: StoredProfile | typeof SAMPLE_V1_PROFILE = SAMPLE_PROFILE): void {
  window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export function readStoredProfile(): unknown {
  const text = window.localStorage.getItem(PROFILE_STORAGE_KEY);
  return text ? JSON.parse(text) : null;
}
