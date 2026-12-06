import * as Phaser from 'phaser';

import { cssVar } from '../../lib/cssVar';

import type { CharacterAppearanceV2 } from '../character/limezu/appearanceV2';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH, PreviewScene, type PreviewMode } from '../scenes/PreviewScene';
import { REGISTRY_APPEARANCE, REGISTRY_PREVIEW_MODE } from './keys';

/** 캐릭터 미리보기용 작은 인스턴스 (200×240) */
export function createPreviewGameConfig(
  parent: HTMLElement,
  appearance: CharacterAppearanceV2,
  mode: PreviewMode,
): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    backgroundColor: cssVar('--c-panel-raised', '#1b2440'),
    pixelArt: true,
    // 미리보기는 키 입력을 받지 않는다 (페이지의 입력칸과 충돌 방지)
    input: { keyboard: false },
    scene: [PreviewScene],
    callbacks: {
      preBoot: (game) => {
        game.registry.set(REGISTRY_APPEARANCE, appearance);
        game.registry.set(REGISTRY_PREVIEW_MODE, mode);
      },
    },
  };
}

