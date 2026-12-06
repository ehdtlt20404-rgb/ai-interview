import type { CSSProperties } from 'react';

import { layerIds, type CharacterAppearanceV2 } from './appearanceV2';
import { LZ_FRAME, LZ_FRAME_H, LZ_FRAME_W, LZ_SHEET_H, LZ_SHEET_W, lzFrameOrigin } from './limezuFrames';
import { lzPart, lzUrl } from './manifest';

/** 썸네일 배율: 16×32 → 64×128 */
export const THUMB_SCALE = 4;

/**
 * 외형의 idle-down 첫 프레임을 CSS 배경 여러 장으로 겹쳐 보여 준다 (캔버스 없이, 픽셀 그대로 확대).
 * CSS는 첫 배경이 맨 위라 합성 순서(몸→…→액세서리)를 뒤집어 넣는다
 */
export function thumbnailStyle(appearance: CharacterAppearanceV2, scale: number = THUMB_SCALE): CSSProperties {
  const { x, y } = lzFrameOrigin(LZ_FRAME.idle('down', 0));
  const urls = layerIds(appearance)
    .map((id) => lzPart(id))
    .filter((p) => p !== undefined)
    .map((p) => `url("${lzUrl(p)}")`)
    .reverse();
  const repeat = (v: string) => urls.map(() => v).join(', ');
  return {
    width: LZ_FRAME_W * scale,
    height: LZ_FRAME_H * scale,
    backgroundImage: urls.join(', '),
    backgroundRepeat: repeat('no-repeat'),
    backgroundSize: repeat(`${LZ_SHEET_W * scale}px ${LZ_SHEET_H * scale}px`),
    backgroundPosition: repeat(`${-x * scale}px ${-y * scale}px`),
    imageRendering: 'pixelated',
  };
}
