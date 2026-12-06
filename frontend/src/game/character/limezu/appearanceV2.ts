import { fnv1a } from '../../../lib/hash';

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
