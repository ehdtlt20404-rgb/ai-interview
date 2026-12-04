/** game.registry 키 */
export const REGISTRY_SPAWN_FROM = 'spawnFrom';

/** 생성 텍스처 키 */
export const TEXTURES = {
  grass: 'grass',
  road: 'road',
  building: (tier: string) => `building-${tier}`,
  player: (facing: string) => `player-${facing}`,
} as const;
