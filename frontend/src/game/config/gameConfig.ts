import * as Phaser from 'phaser';

import { BootScene } from '../scenes/BootScene';
import { TownScene } from '../scenes/TownScene';
import { REGISTRY_SPAWN_FROM } from './keys';
import { VIEW_HEIGHT, VIEW_WIDTH } from './world';

/** 마을 게임 설정. spawnFrom은 ?from= 값 그대로 (검증은 getSpawnPoint가 함) */
export function createTownGameConfig(parent: HTMLElement, spawnFrom: string | null): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    width: VIEW_WIDTH,
    height: VIEW_HEIGHT,
    backgroundColor: '#5d9c4f',
    pixelArt: true,
    physics: { default: 'arcade', arcade: { debug: false } },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
    scene: [BootScene, TownScene],
    callbacks: {
      preBoot: (game) => {
        game.registry.set(REGISTRY_SPAWN_FROM, spawnFrom);
      },
    },
  };
}
