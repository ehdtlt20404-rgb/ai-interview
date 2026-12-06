import {
  HAIR_COLORS,
  OUTFIT_COLORS,
  SKIN_TONES,
  type Accessory,
  type CharacterAppearance,
  type HairStyle,
} from '../CharacterAppearance';
import type { CharacterAppearanceV2 } from './appearanceV2';
import { nearestByColor } from './colorMatch';
import { lzPart } from './manifest';

/** LimeZu 헤어 → 코드 생성 헤어 스타일 */
export function proceduralHairStyle(hairId: string): HairStyle {
  const p = lzPart(hairId);
  if (!p) return 'short';
  if (p.tags.includes('crop')) return 'buzz';
  if (p.label.includes('단발')) return 'bob';
  if (p.tags.includes('long') || p.tags.includes('tied')) return 'long';
  return 'short';
}

/**
 * v2 외형 → 코드 생성(16×20) 외형. LimeZu 이미지를 못 쓸 때 폴백으로 그린다.
 * 색은 manifest 대표색과 가장 가까운 v1 팔레트, 소품은 안경 > 넥타이(의상) > 후드(의상) 순
 */
export function toProceduralLook(a: CharacterAppearanceV2): CharacterAppearance {
  const color = (id: string | null) => (id ? lzPart(id)?.color : null) ?? null;
  const skin = color(a.body);
  const hair = color(a.hair);
  const outfit = color(a.outfit);
  const outfitTags = lzPart(a.outfit)?.tags ?? [];
  const accTags = (a.accessory ? lzPart(a.accessory)?.tags : null) ?? [];
  const accessory: Accessory = accTags.includes('glasses')
    ? 'glasses'
    : outfitTags.includes('tie')
      ? 'tie'
      : outfitTags.includes('hoodie')
        ? 'hood'
        : 'none';
  return {
    name: a.name,
    skin: skin ? nearestByColor(skin, SKIN_TONES, (c) => c) : SKIN_TONES[0],
    hairStyle: proceduralHairStyle(a.hair),
    hairColor: hair ? nearestByColor(hair, HAIR_COLORS, (c) => c) : HAIR_COLORS[0],
    outfit: outfit ? nearestByColor(outfit, OUTFIT_COLORS, (c) => c) : OUTFIT_COLORS[1],
    accessory,
  };
}
