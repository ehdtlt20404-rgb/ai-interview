import type * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import { DEFAULT_APPEARANCE, type CharacterAppearance } from './CharacterAppearance';

export type TextureBuilder = (scene: Phaser.Scene, appearance: CharacterAppearance) => string;

/** 텍스처가 있고 프레임(기본 __BASE 말고)이 등록돼 있어야 쓸 수 있다 */
function usable(scene: Phaser.Scene, key: string): boolean {
  return scene.textures.exists(key) && scene.textures.get(key).frameTotal > 1;
}

function tryBuild(scene: Phaser.Scene, appearance: CharacterAppearance, build: TextureBuilder): string | null {
  try {
    const key = build(scene, appearance);
    return usable(scene, key) ? key : null;
  } catch {
    return null;
  }
}

/**
 * 캐릭터 텍스처를 만든다. 만들지 못했거나(예외·빈 텍스처) 키가 없으면 `[CHAR] texture missing`을 남기고
 * 기본 외형으로 다시 만든다 — 플레이어가 __MISSING(투명) 텍스처로 사라지지 않게.
 */
export function ensureCharacterTexture(scene: Phaser.Scene, appearance: CharacterAppearance, build: TextureBuilder): string {
  const key = tryBuild(scene, appearance, build);
  if (key) {
    return key;
  }
  devLog(`[CHAR] texture missing name=${appearance.name} → default`);
  const fallback = tryBuild(scene, DEFAULT_APPEARANCE, build);
  if (!fallback) {
    throw new Error('default character texture failed');
  }
  return fallback;
}
