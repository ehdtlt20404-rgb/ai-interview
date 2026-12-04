import { afterEach, describe, expect, it, vi } from 'vitest';

import { SAMPLE_PROFILE, readStoredProfile, storeProfile } from '../../test/profile';
import { DEFAULT_APPEARANCE } from '../character/CharacterAppearance';
import { DEFAULT_APPLICANT, validateApplicant, type ApplicantProfile } from './ApplicantProfile';
import { DEFAULT_PROFILE, PROFILE_STORAGE_KEY, loadProfile, saveLastRegion, saveProfile, type StoredProfile } from './profileStorage';

const withApplicant = (patch: Partial<ApplicantProfile>): StoredProfile => ({
  ...SAMPLE_PROFILE,
  applicant: { ...SAMPLE_PROFILE.applicant, ...patch },
});

describe('ApplicantProfile', () => {
  it('rejectsApplicantOverBackendLimits', () => {
    const ok = SAMPLE_PROFILE.applicant;
    expect(validateApplicant(ok)).toEqual({});
    // 경계값은 통과
    expect(
      validateApplicant({
        ...ok,
        role: 'a'.repeat(50),
        resume: 'a'.repeat(2000),
        skills: Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(30, 'x')),
        count: 10,
      }),
    ).toEqual({});
    expect(validateApplicant({ ...ok, count: 3 })).toEqual({});

    expect(validateApplicant({ ...ok, role: 'a'.repeat(51) }).role).toBe('직무는 50자 이하로 입력하세요');
    expect(validateApplicant({ ...ok, role: '  ' }).role).toBe('직무를 입력하세요');
    expect(validateApplicant({ ...ok, resume: 'a'.repeat(2001) }).resume).toBe('이력 요약은 2000자 이하로 입력하세요');
    expect(validateApplicant({ ...ok, skills: [] }).skills).toBe('기술 스택을 1개 이상 추가하세요');
    expect(validateApplicant({ ...ok, skills: Array.from({ length: 11 }, (_, i) => `s${i}`) }).skills).toBe(
      '기술 스택은 최대 10개입니다',
    );
    expect(validateApplicant({ ...ok, skills: ['a'.repeat(31)] }).skills).toBe('기술 이름은 1~30자여야 합니다');
    expect(validateApplicant({ ...ok, count: 2 }).count).toBeDefined();
    expect(validateApplicant({ ...ok, count: 11 }).count).toBeDefined();
    expect(validateApplicant({ ...ok, count: 4.5 }).count).toBeDefined();

    // 저장도 막힌다 (기존 값 유지)
    storeProfile();
    const result = saveProfile(withApplicant({ role: 'a'.repeat(51) }));
    expect(result.ok).toBe(false);
    expect(readStoredProfile()).toEqual(SAMPLE_PROFILE);
  });
});

describe('profileStorage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('savesAndLoadsRoundTrip', () => {
    const result = saveProfile({
      ...SAMPLE_PROFILE,
      appearance: { ...SAMPLE_PROFILE.appearance, name: '  동이  ' },
    });
    expect(result.ok).toBe(true);
    const loaded = loadProfile();
    expect(loaded).toMatchObject({ exists: true, ok: true, reason: '-' });
    expect(loaded.profile).toEqual(SAMPLE_PROFILE); // 이름은 다듬어서 저장
  });

  it('rejectsNameLongerThanTenOnSave', () => {
    const result = saveProfile({ ...SAMPLE_PROFILE, appearance: { ...SAMPLE_PROFILE.appearance, name: '가'.repeat(11) } });
    expect(result).toEqual({ ok: false, errors: { name: '이름은 10자 이하로 입력하세요', applicant: {} } });
    expect(window.localStorage.getItem(PROFILE_STORAGE_KEY)).toBeNull();
  });

  it('fallsBackToDefaultWhenStorageCorrupted', () => {
    // 없음
    expect(loadProfile()).toEqual({ exists: false, ok: false, reason: 'missing', profile: DEFAULT_PROFILE });

    // JSON이 아님
    window.localStorage.setItem(PROFILE_STORAGE_KEY, '{broken');
    expect(loadProfile()).toEqual({ exists: true, ok: false, reason: 'parse', profile: DEFAULT_PROFILE });

    // 모양이 다름
    for (const text of ['[]', 'null', '42', '"text"']) {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, text);
      expect(loadProfile()).toMatchObject({ exists: true, ok: false, reason: 'shape', profile: DEFAULT_PROFILE });
    }

    // 일부 항목만 잘못됨 → 그 항목만 기본값
    window.localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        appearance: { ...SAMPLE_PROFILE.appearance, hairStyle: 'mohawk', name: '가'.repeat(11) },
        applicant: {
          ...SAMPLE_PROFILE.applicant,
          count: 99,
          role: 'a'.repeat(51),
          skills: ['Java', 'java', 'a'.repeat(31), 7],
          level: 'ANGRY',
        },
      }),
    );
    const partial = loadProfile();
    expect(partial.ok).toBe(false);
    expect(partial.reason).toBe('fields:name,hairStyle,skills,role,level,count');
    expect(partial.profile.appearance).toEqual({
      ...SAMPLE_PROFILE.appearance,
      hairStyle: DEFAULT_APPEARANCE.hairStyle,
      name: DEFAULT_APPEARANCE.name,
    });
    expect(partial.profile.applicant).toEqual({
      ...SAMPLE_PROFILE.applicant,
      count: DEFAULT_APPLICANT.count,
      role: DEFAULT_APPLICANT.role,
      level: DEFAULT_APPLICANT.level,
      skills: ['Java'],
    });

    // 저장소 자체가 막혀도 예외 없이 기본값
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(loadProfile()).toMatchObject({ exists: false, profile: DEFAULT_PROFILE });
  });

  it('loadedDefaultIsNotSharedReference', () => {
    const a = loadProfile().profile;
    a.applicant.skills.push('Mutated');
    a.appearance.name = 'Mutated';
    expect(loadProfile().profile).toEqual(DEFAULT_PROFILE);
    expect(DEFAULT_PROFILE.applicant.skills).toEqual([]);
  });

  it('keepsLastRegionAcrossProfileSaves', () => {
    storeProfile();
    // 예전 프로필(lastRegionId 없음)도 그대로 열린다
    const { lastRegionId: _omit, ...legacy } = SAMPLE_PROFILE;
    void _omit;
    storeProfile(legacy);
    expect(loadProfile()).toMatchObject({ exists: true, ok: true, profile: { lastRegionId: null } });
    saveLastRegion('gangnam');
    expect(loadProfile().profile.lastRegionId).toBe('gangnam');
    // 캐릭터를 다시 저장해도(지역을 안 넘기면) 마지막 지역은 남는다
    saveProfile({ ...legacy, appearance: { ...legacy.appearance, name: '동삼' } });
    expect(loadProfile().profile).toMatchObject({ lastRegionId: 'gangnam', appearance: { name: '동삼' } });
    // 잘못된 지역 id는 저장하지 않는다
    saveLastRegion('../etc');
    expect(loadProfile().profile.lastRegionId).toBe('gangnam');
  });
});
