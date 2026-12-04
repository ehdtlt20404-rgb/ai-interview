import { PROFILE_STORAGE_KEY, type StoredProfile } from '../game/profile/profileStorage';

export const SAMPLE_PROFILE: StoredProfile = {
  appearance: { name: '동이', skin: '#EFC093', hairStyle: 'bob', hairColor: '#5A3A22', outfit: '#10B981', accessory: 'glasses' },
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

export function storeProfile(profile: StoredProfile = SAMPLE_PROFILE): void {
  window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export function readStoredProfile(): unknown {
  const text = window.localStorage.getItem(PROFILE_STORAGE_KEY);
  return text ? JSON.parse(text) : null;
}
