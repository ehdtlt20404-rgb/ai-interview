import { CAREERS, LEVELS, LIMITS } from '../../api/types';
import { devLog } from '../../lib/devLog';
import {
  ACCESSORIES,
  DEFAULT_APPEARANCE,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
  isOneOf,
  validateName,
  type CharacterAppearance,
} from '../character/CharacterAppearance';
import {
  DEFAULT_APPEARANCE_V2,
  describeAppearance,
  isValidAppearanceV2,
  logMigration,
  looksLikeV1,
  migrateV1ToV2,
  type CharacterAppearanceV2,
} from '../character/limezu/appearanceV2';
import { isLzId } from '../character/limezu/manifest';
import { DEFAULT_APPLICANT, validateApplicant, type ApplicantErrors, type ApplicantProfile } from './ApplicantProfile';

export const PROFILE_STORAGE_KEY = 'ai-interview.profile.v1';

export interface StoredProfile {
  /** v2 (LimeZu 부품 id). 예전 v1(색 팔레트) 저장값은 읽을 때 v2로 바꾼다 */
  appearance: CharacterAppearanceV2;
  applicant: ApplicantProfile;
  /** 마지막으로 들어간 지역 (없으면 /town → /world) */
  lastRegionId?: string | null;
}

/** 지역 id 형식 (regions.json id) */
const REGION_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const isRegionId = (v: unknown): v is string => typeof v === 'string' && v.length <= 30 && REGION_ID.test(v);

export const DEFAULT_PROFILE: StoredProfile = {
  appearance: { ...DEFAULT_APPEARANCE_V2 },
  applicant: { ...DEFAULT_APPLICANT, skills: [] },
};

export interface ProfileLoadResult {
  /** 저장 키가 있었는지 (없으면 캐릭터를 먼저 만들게 한다) */
  exists: boolean;
  /** 기본값으로 바꾼 항목 없이 그대로 읽었는지 */
  ok: boolean;
  /** ok가 아닐 때 사유: missing | parse | shape | fields:a,b */
  reason: string;
  /** v1 외형을 v2로 바꿔 다시 저장했는지 */
  migrated?: boolean;
  profile: StoredProfile;
}

export interface ProfileErrors {
  name?: string;
  appearance?: string;
  applicant: ApplicantErrors;
}

function cloneDefault(): StoredProfile {
  return { appearance: { ...DEFAULT_PROFILE.appearance }, applicant: { ...DEFAULT_PROFILE.applicant, skills: [] } };
}

/** v1(색 팔레트) 외형 다듬기 — 마이그레이션 입력용 */
function sanitizeAppearanceV1(raw: unknown, invalid: string[]): CharacterAppearance {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  if (r !== raw) {
    invalid.push('appearance');
  }
  const field = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
    const value = r[key];
    if (isOneOf(value, allowed)) {
      return value;
    }
    invalid.push(key);
    return fallback;
  };
  const name = typeof r.name === 'string' && validateName(r.name) === null ? r.name.trim() : null;
  if (name === null) {
    invalid.push('name');
  }
  const d = DEFAULT_APPEARANCE;
  return {
    name: name ?? d.name,
    skin: field('skin', SKIN_TONES, d.skin),
    hairStyle: field('hairStyle', HAIR_STYLES, d.hairStyle),
    hairColor: field('hairColor', HAIR_COLORS, d.hairColor),
    outfit: field('outfit', OUTFIT_COLORS, d.outfit),
    accessory: field('accessory', ACCESSORIES, d.accessory),
  };
}

/** v2 외형 다듬기: 부품마다 manifest id가 아니면 기본값 */
function sanitizeAppearanceV2(raw: unknown, invalid: string[]): CharacterAppearanceV2 {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  if (r !== raw) {
    invalid.push('appearance');
  }
  const d = DEFAULT_APPEARANCE_V2;
  const part = (key: 'body' | 'eyes' | 'outfit' | 'hair'): string => {
    const value = r[key];
    if (isLzId(key, value)) return value;
    invalid.push(key);
    return d[key];
  };
  const name = typeof r.name === 'string' && validateName(r.name) === null ? r.name.trim() : null;
  if (name === null) {
    invalid.push('name');
  }
  let accessory: string | null = null;
  if (r.accessory !== null && r.accessory !== undefined) {
    if (isLzId('accessory', r.accessory)) accessory = r.accessory;
    else invalid.push('accessory');
  }
  return { version: 2, name: name ?? d.name, body: part('body'), eyes: part('eyes'), outfit: part('outfit'), hair: part('hair'), accessory };
}

function sanitizeApplicant(raw: unknown, invalid: string[]): ApplicantProfile {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  if (r !== raw) {
    invalid.push('applicant');
  }
  const d = DEFAULT_APPLICANT;
  const take = <T>(key: string, ok: boolean, value: T, fallback: T): T => {
    if (ok) {
      return value;
    }
    invalid.push(key);
    return fallback;
  };

  let skills: string[] = [];
  if (Array.isArray(r.skills)) {
    const seen = new Set<string>();
    for (const s of r.skills) {
      const t = typeof s === 'string' ? s.trim() : '';
      if (t && t.length <= LIMITS.skillMax && !seen.has(t.toLowerCase()) && skills.length < LIMITS.skillsMax) {
        seen.add(t.toLowerCase());
        skills.push(t);
      }
    }
    if (skills.length !== r.skills.length) {
      invalid.push('skills');
    }
  } else {
    invalid.push('skills');
    skills = [...d.skills];
  }

  const role = typeof r.role === 'string' ? r.role.trim() : '';
  const count = r.count;
  return {
    career: take('career', isOneOf(r.career, CAREERS), r.career as ApplicantProfile['career'], d.career),
    skills,
    role: take('role', role.length > 0 && role.length <= LIMITS.roleMax, role, d.role),
    level: take('level', isOneOf(r.level, LEVELS), r.level as ApplicantProfile['level'], d.level),
    count: take(
      'count',
      typeof count === 'number' && Number.isInteger(count) && count >= LIMITS.countMin && count <= LIMITS.countMax,
      count as number,
      d.count,
    ),
    includeAiQuestion: take(
      'includeAiQuestion',
      typeof r.includeAiQuestion === 'boolean',
      r.includeAiQuestion as boolean,
      d.includeAiQuestion,
    ),
    resume: take(
      'resume',
      typeof r.resume === 'string' && r.resume.length <= LIMITS.resumeMax,
      r.resume as string,
      d.resume,
    ),
  };
}

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(PROFILE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function finish(result: ProfileLoadResult): ProfileLoadResult {
  devLog(`[CHAR] load ok=${result.ok} reason=${result.reason}`);
  return result;
}

/** 저장된 프로필을 읽는다. 깨진 JSON·잘못된 값은 항목별로 기본값으로 바꾼다 (예외를 던지지 않음) */
export function loadProfile(): ProfileLoadResult {
  const text = readStorage();
  if (text === null) {
    return finish({ exists: false, ok: false, reason: 'missing', profile: cloneDefault() });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return finish({ exists: true, ok: false, reason: 'parse', profile: cloneDefault() });
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return finish({ exists: true, ok: false, reason: 'shape', profile: cloneDefault() });
  }
  const r = raw as Record<string, unknown>;
  const invalid: string[] = [];
  const migrating = looksLikeV1(r.appearance);
  const appearance = migrating ? migrateV1ToV2(sanitizeAppearanceV1(r.appearance, invalid)) : sanitizeAppearanceV2(r.appearance, invalid);
  const profile: StoredProfile = {
    appearance,
    applicant: sanitizeApplicant(r.applicant, invalid),
    lastRegionId: isRegionId(r.lastRegionId) ? r.lastRegionId : null,
  };
  // 예전 프로필에는 lastRegionId가 없다 → 잘못된 값일 때만 invalid
  if (r.lastRegionId !== undefined && r.lastRegionId !== null && !isRegionId(r.lastRegionId)) {
    invalid.push('lastRegionId');
  }
  const ok = invalid.length === 0;
  if (migrating) {
    // 한 번만 바꾸도록 바로 다시 저장 (지원자 정보·마지막 지역은 그대로)
    let saved = true;
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      saved = false;
    }
    logMigration(saved, `name=${appearance.name} look=${describeAppearance(appearance)}`);
  }
  return finish({ exists: true, ok, reason: ok ? '-' : `fields:${invalid.join(',')}`, profile, migrated: migrating });
}

/** 저장 전 검증 (백엔드와 같은 제한 + 이름 1~10자 + 옵션 허용 목록) */
export function validateProfile(p: StoredProfile): ProfileErrors {
  const errors: ProfileErrors = { applicant: validateApplicant(p.applicant) };
  const nameError = validateName(p.appearance.name);
  if (nameError) {
    errors.name = nameError;
  }
  // 이름 오류는 위에서 따로 알리므로 부품만 본다
  if (!isValidAppearanceV2({ ...p.appearance, name: DEFAULT_APPEARANCE_V2.name })) {
    errors.appearance = '허용되지 않은 외형 옵션입니다';
  }
  return errors;
}

export function hasProfileErrors(e: ProfileErrors): boolean {
  return Boolean(e.name || e.appearance) || Object.keys(e.applicant).length > 0;
}

export type SaveProfileResult = { ok: true; profile: StoredProfile } | { ok: false; errors: ProfileErrors };

/** 검증 후 저장. 저장값은 다듬어서(trim) 넣는다. lastRegionId를 안 넘기면 저장돼 있던 값을 유지 */
export function saveProfile(p: StoredProfile): SaveProfileResult {
  const errors = validateProfile(p);
  if (hasProfileErrors(errors)) {
    return { ok: false, errors };
  }
  const kept = p.lastRegionId === undefined ? loadProfile().profile.lastRegionId : p.lastRegionId;
  const profile: StoredProfile = {
    appearance: { ...p.appearance, name: p.appearance.name.trim() },
    applicant: { ...p.applicant, role: p.applicant.role.trim(), skills: p.applicant.skills.map((s) => s.trim()) },
    lastRegionId: isRegionId(kept) ? kept : null,
  };
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    return { ok: false, errors: { applicant: {}, appearance: '브라우저 저장소에 저장하지 못했습니다' } };
  }
  devLog(
    `[CHAR] save name=${profile.appearance.name} hair=${profile.appearance.hair} outfit=${profile.appearance.outfit} acc=${profile.appearance.accessory ?? 'none'}`,
  );
  return { ok: true, profile };
}

/** 지역에 들어갈 때 마지막 지역만 바꿔 저장 (프로필이 없거나 깨졌으면 아무것도 안 함) */
export function saveLastRegion(regionId: string): void {
  const loaded = loadProfile();
  if (!loaded.exists || !isRegionId(regionId) || loaded.profile.lastRegionId === regionId) {
    return;
  }
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({ ...loaded.profile, lastRegionId: regionId }));
    devLog(`[CHAR] lastRegion=${regionId}`);
  } catch {
    // 저장소를 못 쓰면 다음에 /world를 다시 보여 줄 뿐
  }
}
