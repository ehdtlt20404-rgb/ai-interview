import { afterEach, describe, expect, it, vi } from 'vitest';

import { SAMPLE_V1_PROFILE, readStoredProfile, storeProfile } from '../../../test/profile';
import { HAIR_STYLES, SKIN_TONES, randomAppearance, type CharacterAppearance } from '../CharacterAppearance';
import { PROFILE_STORAGE_KEY, loadProfile } from '../../profile/profileStorage';
import {
  DEFAULT_APPEARANCE_V2,
  REALISTIC_BODIES,
  isValidAppearanceV2,
  layerIds,
  limezuTextureKey,
  migrateV1ToV2,
  randomAppearanceV2,
} from './appearanceV2';
import { LZ_MANIFEST, isLzId, lzPart } from './manifest';

/** 결정적 난수 (mulberry32) */
function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

describe('appearance v2', () => {
  afterEach(() => window.localStorage.clear());

  it('randomAppearanceV2UsesOnlyManifestIds', () => {
    const rng = seeded(7);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const a = randomAppearanceV2('동이', rng);
      expect(isValidAppearanceV2(a), JSON.stringify(a)).toBe(true);
      expect(a.name).toBe('동이');
      // 판타지 피부는 랜덤에 안 나온다
      expect(lzPart(a.body)!.tags).toContain('realistic');
      layerIds(a).forEach((id) => seen.add(id));
    }
    // 대부분의 부품이 고르게 나온다
    expect(seen.size).toBeGreaterThan(LZ_MANIFEST.parts.length * 0.8);
    // 후보를 좁힐 수 있다
    const formal = LZ_MANIFEST.parts.filter((p) => p.tags.includes('formal'));
    for (let i = 0; i < 30; i++) expect(formal.map((f) => f.id)).toContain(randomAppearanceV2('x', rng, { outfits: formal }).outfit);
  });

  it('validatesAllowedIds', () => {
    expect(isValidAppearanceV2(DEFAULT_APPEARANCE_V2)).toBe(true);
    expect(isValidAppearanceV2({ ...DEFAULT_APPEARANCE_V2, accessory: 'glasses-01' })).toBe(true);
    expect(isValidAppearanceV2({ ...DEFAULT_APPEARANCE_V2, hair: 'body-01' })).toBe(false);
    expect(isValidAppearanceV2({ ...DEFAULT_APPEARANCE_V2, accessory: 'crown' })).toBe(false);
    expect(isValidAppearanceV2({ ...DEFAULT_APPEARANCE_V2, version: 1 })).toBe(false);
    expect(isValidAppearanceV2({ ...DEFAULT_APPEARANCE_V2, name: '' })).toBe(false);
    expect(isValidAppearanceV2(null)).toBe(false);
    // 텍스처 키는 이름과 무관
    expect(limezuTextureKey({ ...DEFAULT_APPEARANCE_V2, name: 'a' })).toBe(limezuTextureKey(DEFAULT_APPEARANCE_V2));
  });

  it('migratesEveryV1CombinationToValidV2', () => {
    const rng = seeded(3);
    for (let i = 0; i < 200; i++) {
      const v1: CharacterAppearance = randomAppearance('홍길동', rng);
      const v2 = migrateV1ToV2(v1);
      expect(isValidAppearanceV2(v2), JSON.stringify(v1)).toBe(true);
      expect(v2.name).toBe('홍길동');
      expect(REALISTIC_BODIES.map((b) => b.id)).toContain(v2.body);
    }
    // 피부 밝기 순서가 대체로 유지된다: 가장 밝은 v1 피부 → 밝은 몸, 가장 어두운 → 어두운 몸
    const base: CharacterAppearance = { name: 'a', skin: SKIN_TONES[0], hairStyle: 'short', hairColor: '#2B2118', outfit: '#3B82F6', accessory: 'none' };
    const light = lzPart(migrateV1ToV2(base).body)!.color!;
    const dark = lzPart(migrateV1ToV2({ ...base, skin: SKIN_TONES[3] }).body)!.color!;
    const luma = (h: string) => [1, 3, 5].reduce((s, i) => s + Number.parseInt(h.slice(i, i + 2), 16), 0);
    expect(luma(light)).toBeGreaterThan(luma(dark));
    // 스타일 → 비슷한 헤어
    for (const style of HAIR_STYLES) {
      const hair = lzPart(migrateV1ToV2({ ...base, hairStyle: style }).hair)!;
      if (style === 'buzz') expect(hair.tags).toContain('crop');
      if (style === 'bob') expect(hair.label).toContain('단발');
      if (style === 'long') expect(hair.tags).toContain('long');
    }
    // 옷 색 → 캐주얼, 소품: 안경 → 안경, 넥타이 → 넥타이 의상, 후드 → 후드 의상
    expect(lzPart(migrateV1ToV2(base).outfit)!.tags).toEqual(['casual']);
    expect(lzPart(migrateV1ToV2({ ...base, accessory: 'glasses' }).accessory!)!.tags).toContain('glasses');
    expect(lzPart(migrateV1ToV2({ ...base, accessory: 'tie' }).outfit)!.tags).toContain('tie');
    expect(lzPart(migrateV1ToV2({ ...base, accessory: 'hood' }).outfit)!.tags).toContain('hoodie');
    expect(migrateV1ToV2({ ...base, accessory: 'tie' }).accessory).toBeNull();
  });

  it('migratesV1ProfileToV2KeepingApplicant', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    storeProfile({ ...SAMPLE_V1_PROFILE, lastRegionId: 'busan' });

    const loaded = loadProfile();
    expect(loaded).toMatchObject({ exists: true, ok: true, migrated: true });
    const a = loaded.profile.appearance;
    expect(isValidAppearanceV2(a)).toBe(true);
    expect(a).toMatchObject({ version: 2, name: '동이' });
    expect(lzPart(a.hair)!.label).toContain('단발'); // v1 bob
    expect(lzPart(a.accessory!)!.tags).toContain('glasses'); // v1 glasses
    expect(isLzId('outfit', a.outfit)).toBe(true);
    // 이력서·마지막 지역은 그대로
    expect(loaded.profile.applicant).toEqual(SAMPLE_V1_PROFILE.applicant);
    expect(loaded.profile.lastRegionId).toBe('busan');
    // 바뀐 값으로 다시 저장 → 다음에 읽을 때는 마이그레이션 없음
    expect(readStoredProfile()).toEqual(loaded.profile);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[CHAR\] migrate v1->v2 ok=true name=동이 /));
    const again = loadProfile();
    expect(again.migrated).toBe(false);
    expect(again.profile).toEqual(loaded.profile);

    // 깨진 v1 값은 항목별 기본값 후 변환 (예외 없음)
    window.localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({ ...SAMPLE_V1_PROFILE, appearance: { ...SAMPLE_V1_PROFILE.appearance, hairStyle: 'mohawk', skin: 'blue' } }),
    );
    const broken = loadProfile();
    expect(broken).toMatchObject({ ok: false, reason: 'fields:skin,hairStyle', migrated: true });
    expect(isValidAppearanceV2(broken.profile.appearance)).toBe(true);
  });
});
