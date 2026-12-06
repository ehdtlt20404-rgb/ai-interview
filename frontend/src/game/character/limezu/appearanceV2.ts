import { fnv1a } from '../../../lib/hash';
import { DEFAULT_NAME, validateName, type CharacterAppearance as CharacterAppearanceV1 } from '../CharacterAppearance';
import { devLog } from '../../../lib/devLog';
import { nearestByColor } from './colorMatch';
import { LZ_ACCESSORIES, LZ_BODIES, LZ_EYES, LZ_HAIRS, LZ_OUTFITS, isLzId, lzPart, type LzPartEntry } from './manifest';

/**
 * 캐릭터 외형 v2 (6-B, LimeZu 부품). 값은 manifest id. 이름은 머리 위 이름표 (텍스처에는 그리지 않는다)
 */
export interface CharacterAppearanceV2 {
  version: 2;
  body: string;
  eyes: string;
  outfit: string;
  hair: string;
  accessory: string | null;
  name: string;
}

/** 합성 순서: 몸 → 눈 → 의상 → 헤어 → 액세서리 (뒤에 그린 것이 위) */
export function layerIds(a: CharacterAppearanceV2): string[] {
  return [a.body, a.eyes, a.outfit, a.hair, ...(a.accessory ? [a.accessory] : [])];
}

/** 외형 → 텍스처 키 `lz-{hash}` (이름 제외, 부품 id만) */
export function limezuTextureKey(a: CharacterAppearanceV2): string {
  return `lz-${fnv1a(layerIds(a).join('|')).toString(16).padStart(8, '0')}`;
}

// ===== 기본값·검증·랜덤·v1 변환 =====

export const DEFAULT_APPEARANCE_V2: CharacterAppearanceV2 = {
  version: 2,
  name: DEFAULT_NAME,
  body: 'body-02',
  eyes: 'eyes-01',
  outfit: 'outfit-10-01',
  hair: 'hair-01-04',
  accessory: null,
};

/** 랜덤·NPC·면접관에 쓰는 몸 (판타지 피부 제외) */
export const REALISTIC_BODIES = LZ_BODIES.filter((b) => b.tags.includes('realistic'));

/** 이름 + 모든 부품이 manifest id인지 */
export function isValidAppearanceV2(a: unknown): a is CharacterAppearanceV2 {
  if (typeof a !== 'object' || a === null) return false;
  const r = a as Record<string, unknown>;
  return (
    r.version === 2 &&
    typeof r.name === 'string' &&
    validateName(r.name) === null &&
    isLzId('body', r.body) &&
    isLzId('eyes', r.eyes) &&
    isLzId('outfit', r.outfit) &&
    isLzId('hair', r.hair) &&
    (r.accessory === null || isLzId('accessory', r.accessory))
  );
}

function pick<T>(list: readonly T[], rng: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))] as T;
}

export interface RandomOptions {
  /** 의상 후보를 좁힌다 (예: 정장만) */
  outfits?: readonly LzPartEntry[];
  hairs?: readonly LzPartEntry[];
  /** 액세서리를 달 확률 (기본 0.35) */
  accessoryChance?: number;
  accessories?: readonly LzPartEntry[];
}

/** manifest 안에서만 무작위 (몸은 현실 피부만). 이름은 그대로 */
export function randomAppearanceV2(
  name: string = DEFAULT_NAME,
  rng: () => number = Math.random,
  options: RandomOptions = {},
): CharacterAppearanceV2 {
  const accessoryChance = options.accessoryChance ?? 0.35;
  return {
    version: 2,
    name,
    body: pick(REALISTIC_BODIES, rng).id,
    eyes: pick(LZ_EYES, rng).id,
    outfit: pick(options.outfits ?? LZ_OUTFITS, rng).id,
    hair: pick(options.hairs ?? LZ_HAIRS, rng).id,
    accessory: rng() < accessoryChance ? pick(options.accessories ?? LZ_ACCESSORIES, rng).id : null,
  };
}

const V1_HAIR_MATCH: Record<CharacterAppearanceV1['hairStyle'], (h: LzPartEntry) => boolean> = {
  short: (h) => h.tags.includes('short') && !h.tags.includes('crop'),
  bob: (h) => h.label.includes('단발'),
  long: (h) => h.tags.includes('long') && !h.label.includes('단발'),
  buzz: (h) => h.tags.includes('crop'),
};

/**
 * v1(색 팔레트) 외형 → v2. 피부 → 가장 가까운 몸(현실 피부), 헤어 스타일 → 비슷한 헤어 중 가장 가까운 색,
 * 옷 색 → 가장 가까운 캐주얼 의상. 소품: 안경 → 안경, 넥타이 → 넥타이 정장 의상, 후드 → 후드 의상. 이름은 그대로
 */
export function migrateV1ToV2(v1: CharacterAppearanceV1): CharacterAppearanceV2 {
  const casual = LZ_OUTFITS.filter((o) => !o.tags.includes('formal') && !o.tags.includes('hoodie'));
  const outfitPool =
    v1.accessory === 'tie'
      ? LZ_OUTFITS.filter((o) => o.tags.includes('tie'))
      : v1.accessory === 'hood'
        ? LZ_OUTFITS.filter((o) => o.tags.includes('hoodie'))
        : casual;
  const hairPool = LZ_HAIRS.filter(V1_HAIR_MATCH[v1.hairStyle]);
  const color = (p: LzPartEntry) => p.color;
  return {
    version: 2,
    name: v1.name,
    body: nearestByColor(v1.skin, REALISTIC_BODIES, color).id,
    eyes: DEFAULT_APPEARANCE_V2.eyes,
    outfit: nearestByColor(v1.outfit, outfitPool, color).id,
    hair: nearestByColor(v1.hairColor, hairPool.length ? hairPool : LZ_HAIRS, color).id,
    accessory: v1.accessory === 'glasses' ? (LZ_ACCESSORIES.find((a) => a.tags.includes('glasses'))?.id ?? null) : null,
  };
}

/** 저장된 외형이 v1 모양인지 (version 없음 + v1 필드) */
export function looksLikeV1(raw: unknown): boolean {
  if (typeof raw !== 'object' || raw === null) return false;
  const r = raw as Record<string, unknown>;
  return r.version === undefined && typeof r.skin === 'string' && typeof r.hairStyle === 'string';
}

/** 로그용: 부품 이름 */
export function describeAppearance(a: CharacterAppearanceV2): string {
  return [a.body, a.hair, a.outfit, a.accessory ?? '-'].map((id) => lzPart(id)?.label ?? id).join(' / ');
}

export function logMigration(ok: boolean, detail: string): void {
  devLog(`[CHAR] migrate v1->v2 ok=${ok} ${detail}`);
}
