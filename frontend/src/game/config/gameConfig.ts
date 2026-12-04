import * as Phaser from 'phaser';

import { BootScene } from '../scenes/BootScene';
import { DebugTilesScene } from '../scenes/DebugTilesScene';
import { TownScene } from '../scenes/TownScene';
import type { CharacterAppearance } from '../character/CharacterAppearance';
import { REGISTRY_APPEARANCE, REGISTRY_DEBUG_TILES, REGISTRY_SPAWN_FROM } from './keys';
import { VIEW_HEIGHT, VIEW_WIDTH } from './world';

/**
 * 마을 게임 설정. spawnFrom은 ?from= 값 그대로 (검증은 getSpawnPoint가 함).
 * debugTiles면 마을 대신 타일 카탈로그 (개발 모드에서만 호출부가 켠다)
 */
export function createTownGameConfig(
  parent: HTMLElement,
  spawnFrom: string | null,
  appearance: CharacterAppearance,
  debugTiles = false,
): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    width: VIEW_WIDTH,
    height: VIEW_HEIGHT,
    backgroundColor: '#3f4a5a',
    pixelArt: true,
    roundPixels: true,
    physics: { default: 'arcade', arcade: { debug: false } },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
    scene: [BootScene, TownScene, DebugTilesScene],
    callbacks: {
      preBoot: (game) => {
        game.registry.set(REGISTRY_SPAWN_FROM, spawnFrom);
        game.registry.set(REGISTRY_APPEARANCE, appearance);
        game.registry.set(REGISTRY_DEBUG_TILES, debugTiles);
      },
    },
  };
}
