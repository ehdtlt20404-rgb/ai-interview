/** game.registry 키 */
export const REGISTRY_SPAWN_FROM = 'spawnFrom';
/** 플레이어 외형 (CharacterAppearance) */
export const REGISTRY_APPEARANCE = 'appearance';
/** 캐릭터 미리보기 모드 (PreviewMode) */
export const REGISTRY_PREVIEW_MODE = 'previewMode';

/** 생성 텍스처 키 */
export const TEXTURES = {
  grass: 'grass',
  road: 'road',
  building: (tier: string) => `building-${tier}`,
} as const;
