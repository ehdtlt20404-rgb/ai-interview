/** 캐릭터 외형. 색은 '#RRGGBB' 문자열(저장·비교용), 그릴 때 숫자로 바꾼다 */

export const SKIN_TONES = ['#FAD9B8', '#EFC093', '#C98E5A', '#8A5A36'] as const;
export const HAIR_STYLES = ['short', 'bob', 'long', 'buzz'] as const;
export const HAIR_COLORS = ['#2B2118', '#5A3A22', '#A0522D', '#D6B370', '#8C8C8C', '#3B4A8C'] as const;
export const OUTFIT_COLORS = [
  '#1F2937',
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#F3F4F6',
] as const;
export const ACCESSORIES = ['none', 'glasses', 'tie', 'hood'] as const;

export type SkinTone = (typeof SKIN_TONES)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type HairColor = (typeof HAIR_COLORS)[number];
export type OutfitColor = (typeof OUTFIT_COLORS)[number];
export type Accessory = (typeof ACCESSORIES)[number];

export interface CharacterAppearance {
  /** 머리 위 이름표. 1~10자 */
  name: string;
  skin: SkinTone;
  hairStyle: HairStyle;
  hairColor: HairColor;
  outfit: OutfitColor;
  accessory: Accessory;
}

export const HAIR_STYLE_LABEL: Record<HairStyle, string> = {
  short: '짧은머리',
  bob: '단발',
  long: '긴머리',
  buzz: '까까머리',
};

export const ACCESSORY_LABEL: Record<Accessory, string> = {
  none: '없음',
  glasses: '안경',
  tie: '넥타이',
  hood: '후드',
};

export const NAME_MAX = 10;
export const DEFAULT_NAME = '지원자';

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  name: DEFAULT_NAME,
  skin: '#FAD9B8',
  hairStyle: 'short',
  hairColor: '#2B2118',
  outfit: '#3B82F6',
  accessory: 'none',
};

/** 글자 수 (한글·이모지도 1자) */
export function nameLength(name: string): number {
  return Array.from(name.trim()).length;
}

/** 이름 검증. 통과면 null, 아니면 사유 */
export function validateName(name: string): string | null {
  const length = nameLength(name);
  if (length === 0) {
    return '이름을 입력하세요';
  }
  if (length > NAME_MAX) {
    return `이름은 ${NAME_MAX}자 이하로 입력하세요`;
  }
  return null;
}

export function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

/** 모든 항목이 허용 목록 안이고 이름이 유효한지 */
export function isValidAppearance(a: unknown): a is CharacterAppearance {
  if (typeof a !== 'object' || a === null) {
    return false;
  }
  const r = a as Record<string, unknown>;
  return (
    typeof r.name === 'string' &&
    validateName(r.name) === null &&
    isOneOf(r.skin, SKIN_TONES) &&
    isOneOf(r.hairStyle, HAIR_STYLES) &&
    isOneOf(r.hairColor, HAIR_COLORS) &&
    isOneOf(r.outfit, OUTFIT_COLORS) &&
    isOneOf(r.accessory, ACCESSORIES)
  );
}

function pickRandom<T>(list: readonly T[], rng: () => number): T {
  const index = Math.min(list.length - 1, Math.floor(rng() * list.length));
  return list[index] as T;
}

/** 허용 목록 안에서만 무작위. 이름은 그대로 둔다 */
export function randomAppearance(name: string = DEFAULT_NAME, rng: () => number = Math.random): CharacterAppearance {
  return {
    name,
    skin: pickRandom(SKIN_TONES, rng),
    hairStyle: pickRandom(HAIR_STYLES, rng),
    hairColor: pickRandom(HAIR_COLORS, rng),
    outfit: pickRandom(OUTFIT_COLORS, rng),
    accessory: pickRandom(ACCESSORIES, rng),
  };
}

/** '#RRGGBB' → 0xRRGGBB */
export function hexToNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}
