import type * as Phaser from 'phaser';

import { devLog } from '../../../lib/devLog';
import { layerIds, limezuTextureKey, type CharacterAppearanceV2 } from './appearanceV2';
import { LZ_FRAME_COUNT, LZ_FRAME_H, LZ_FRAME_W, LZ_SHEET_H, LZ_SHEET_W, lzFrameOrigin } from './limezuFrames';
import { lzPart, lzPartTextureKey } from './manifest';

/** 부품 이미지가 없거나(로드 실패·manifest에 없는 id) 합성에 실패 */
export class LimezuTextureError extends Error {}

/**
 * LimeZu 부품을 프레임마다 몸 → 눈 → 의상 → 헤어 → 액세서리 순서로 캔버스 하나에 겹쳐 스프라이트시트로 등록한다.
 * 키는 `lz-{hash}`, 같은 외형이면 다시 만들지 않는다. 부품 이미지는 미리 로드돼 있어야 한다 (queueLimezuParts / loadLimezuParts).
 * 실패하면 LimezuTextureError (부분 생성된 텍스처는 지운다).
 */
export function buildLimezuCharacterTexture(scene: Phaser.Scene, appearance: CharacterAppearanceV2): string {
  const layers = layerIds(appearance);
  const key = limezuTextureKey(appearance);
  const cached = scene.textures.exists(key);
  devLog(`[CHAR] texture key=${key} layers=${layers.join(',')} cached=${cached}`);
  if (cached) return key;

  const sources = layers.map((id) => {
    if (!lzPart(id)) throw new LimezuTextureError(`unknown-part:${id}`);
    const partKey = lzPartTextureKey(id);
    if (!scene.textures.exists(partKey)) throw new LimezuTextureError(`missing-part:${id}`);
    return scene.textures.get(partKey).getSourceImage() as CanvasImageSource;
  });

  const texture = scene.textures.createCanvas(key, LZ_SHEET_W, LZ_SHEET_H);
  if (!texture) throw new LimezuTextureError(`canvas-failed:${key}`);
  try {
    const ctx = texture.getContext();
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < LZ_FRAME_COUNT; i++) {
      const { x, y } = lzFrameOrigin(i);
      for (const src of sources) ctx.drawImage(src, x, y, LZ_FRAME_W, LZ_FRAME_H, x, y, LZ_FRAME_W, LZ_FRAME_H);
      texture.add(i, 0, x, y, LZ_FRAME_W, LZ_FRAME_H);
    }
    texture.refresh();
  } catch (e) {
    scene.textures.remove(key);
    throw new LimezuTextureError(`compose-failed:${e instanceof Error ? e.message : String(e)}`);
  }
  return key;
}
