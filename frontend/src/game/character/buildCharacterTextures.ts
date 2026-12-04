import * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import type { CharacterAppearance } from './CharacterAppearance';
import { drawCharacter, outlinePixels, type Painter, type Pose } from './drawCharacter';
import {
  ANIM,
  DIRECTIONS,
  FRAME,
  FRAME_COUNT,
  FRAME_H,
  FRAME_W,
  HEAD_TOP_Y,
  OUTLINE_COLOR,
  SHEET_H,
  SHEET_W,
  WALK_BOB,
  WALK_FPS,
  WALK_FRAMES,
  SIT_DY,
  frameOrigin,
  textureKeyOf,
  type Direction,
} from './frames';

/** 프레임 번호 → 자세 */
function poseOf(index: number): Pose {
  const sit: Pose = { dir: 'down', legs: { kind: 'hidden' }, bodyDy: SIT_DY, headDy: 0, headTilt: 0 };
  if (index === FRAME.sitFront) return sit;
  if (index === FRAME.sitBack) return { ...sit, dir: 'up' };
  if (index === FRAME.nod) return { ...sit, headDy: 1 };
  if (index === FRAME.tilt) return { ...sit, headTilt: 1 };
  const dir = DIRECTIONS[Math.floor(index / (1 + WALK_FRAMES))] as Direction;
  const k = index % (1 + WALK_FRAMES);
  if (k === 0) {
    return { dir, legs: { kind: 'stand' }, bodyDy: 0, headDy: 0, headTilt: 0 };
  }
  const step = k - 1;
  return { dir, legs: { kind: 'walk', step }, bodyDy: WALK_BOB[step] ?? 0, headDy: 0, headTilt: 0 };
}

/**
 * 외형의 전체 프레임을 캔버스 텍스처 하나에 16×20 도트로 그리고(프레임마다 1px 외곽선) 스프라이트시트로 등록한다.
 * 키는 `char-{hash}`이고, 같은 외형이면 다시 그리지 않는다. 반환값은 텍스처 키.
 */
export function buildCharacterTextures(scene: Phaser.Scene, appearance: CharacterAppearance): string {
  const key = textureKeyOf(appearance);
  const cached = scene.textures.exists(key);
  devLog(`[CHAR] texture key=${key} cached=${cached}`);
  if (cached) {
    return key;
  }
  const texture = scene.textures.createCanvas(key, SHEET_W, SHEET_H);
  if (!texture) {
    throw new Error(`canvas texture failed: ${key}`);
  }
  const ctx = texture.getContext();
  const painter: Painter = {
    rect: (x, y, w, h, color) => {
      if (w <= 0 || h <= 0) return;
      ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      ctx.fillRect(x, y, w, h);
    },
  };
  for (let i = 0; i < FRAME_COUNT; i++) {
    const o = frameOrigin(i);
    drawCharacter(painter, o.x, o.y, appearance, poseOf(i));
  }
  const image = ctx.getImageData(0, 0, SHEET_W, SHEET_H);
  for (let i = 0; i < FRAME_COUNT; i++) {
    const o = frameOrigin(i);
    outlinePixels(image.data, SHEET_W, { x: o.x, y: o.y, w: FRAME_W, h: FRAME_H }, OUTLINE_COLOR);
  }
  ctx.putImageData(image, 0, 0);
  for (let i = 0; i < FRAME_COUNT; i++) {
    const o = frameOrigin(i);
    texture.add(i, 0, o.x, o.y, FRAME_W, FRAME_H);
  }
  texture.refresh();
  return key;
}

/**
 * 스프라이트 로컬 애니메이션 등록 (walk-{dir}, idle-{dir}, sit-front, sit-back, react-nod, react-tilt).
 * 로컬이라 캐릭터마다 같은 키를 쓴다. 외형이 바뀌면 다시 호출한다.
 */
export function applyCharacterAnimations(sprite: Phaser.GameObjects.Sprite, textureKey: string): void {
  const frames = (indices: number[]) => indices.map((frame) => ({ key: textureKey, frame }));
  const define = (key: string, indices: number[], frameRate: number, repeat: number) => {
    sprite.anims.remove(key);
    sprite.anims.create({ key, frames: frames(indices), frameRate, repeat });
  };
  for (const dir of DIRECTIONS) {
    define(ANIM.walk(dir), [1, 2, 3, 4].map((s) => FRAME.walk(dir, s - 1)), WALK_FPS, -1);
    define(ANIM.idle(dir), [FRAME.idle(dir)], 1, 0);
  }
  define(ANIM.sitFront, [FRAME.sitFront], 1, 0);
  define(ANIM.sitBack, [FRAME.sitBack], 1, 0);
  define(ANIM.nod, [FRAME.nod, FRAME.sitFront, FRAME.nod, FRAME.sitFront], 4, 0);
  define(ANIM.tilt, [FRAME.tilt, FRAME.tilt, FRAME.tilt, FRAME.sitFront], 4, 0);
}

/** 머리 위 이름표 (사용자 입력은 Phaser Text로만 그린다) */
export function createNameLabel(scene: Phaser.Scene, name: string): Phaser.GameObjects.Text {
  return scene.add
    .text(0, 0, name, {
      resolution: 2,
      fontFamily: 'sans-serif',
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#ffffff',
      backgroundColor: '#1f2937aa',
      padding: { x: 4, y: 1 },
    })
    .setOrigin(0.5, 1);
}

/** 스프라이트 중심 → 이름표 아래끝 (논리 px, 화면에서는 배율을 곱한다) */
export const LABEL_OFFSET_Y = FRAME_H / 2 - HEAD_TOP_Y + 1;
