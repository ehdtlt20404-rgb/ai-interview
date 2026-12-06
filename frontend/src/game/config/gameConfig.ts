import * as Phaser from 'phaser';

import type { Company } from '../../api/types';
import { cssVar } from '../../lib/cssVar';
import { BootScene } from '../scenes/BootScene';
import { DebugTilesScene } from '../scenes/DebugTilesScene';
import { TownScene } from '../scenes/TownScene';
import type { CharacterAppearanceV2 } from '../character/limezu/appearanceV2';
import type { TownLayout } from '../maps/townLayout';
import {
  REGISTRY_APPEARANCE,
  REGISTRY_COMPANIES,
  REGISTRY_DEBUG_COLLISION,
  REGISTRY_DEBUG_TILES,
  REGISTRY_LAYOUT,
  REGISTRY_SPAWN_FROM,
} from './keys';

export interface TownGameOptions {
  /** ?from= 값 그대로 (검증은 getSpawnPoint가 함) */
  spawnFrom: string | null;
  appearance: CharacterAppearanceV2;
  /** 회사 카탈로그 (불러오지 못했으면 null → 건물은 "준비 중") */
  companies: Company[] | null;
  /** 지역 마을 레이아웃 (buildRegionLayout) */
  layout: TownLayout;
  /** 마을 대신 타일 카탈로그 (개발 모드에서만 호출부가 켠다) */
  debugTiles?: boolean;
  /** 충돌 박스 오버레이를 켠 채 시작 (개발 모드에서만 호출부가 켠다) */
  debugCollision?: boolean;
}

/** 마을 게임 설정 */
export function createTownGameConfig(parent: HTMLElement, options: TownGameOptions): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    // 캔버스 = 부모(네비 아래 전체) 크기. 창이 바뀌면 Scale.RESIZE가 따라가고 씬이 카메라를 다시 맞춘다
    width: '100%',
    height: '100%',
    backgroundColor: cssVar('--c-bg', '#0b1020'),
    pixelArt: true,
    roundPixels: true,
    physics: { default: 'arcade', arcade: { debug: false } },
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: [BootScene, TownScene, DebugTilesScene],
    callbacks: {
      preBoot: (game) => {
        game.registry.set(REGISTRY_SPAWN_FROM, options.spawnFrom);
        game.registry.set(REGISTRY_APPEARANCE, options.appearance);
        game.registry.set(REGISTRY_COMPANIES, options.companies);
        game.registry.set(REGISTRY_LAYOUT, options.layout);
        game.registry.set(REGISTRY_DEBUG_TILES, options.debugTiles ?? false);
        game.registry.set(REGISTRY_DEBUG_COLLISION, options.debugCollision ?? false);
      },
      // 캔버스를 block으로: inline이면 아래 글줄 틈(몇 px)만큼 부모가 커지고, Scale.RESIZE가 그 부모 크기를
      // 다시 읽어 캔버스를 키우는 일이 반복된다 (부모 높이 CSS가 빠졌을 때 캔버스가 끝없이 커져 플레이어가 화면 밖으로)
      postBoot: (game) => {
        game.canvas.style.display = 'block';
      },
    },
  };
}
