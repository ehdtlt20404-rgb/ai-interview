import * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import type { CharacterAppearance } from './CharacterAppearance';
import { drawCharacter, type Pose } from './drawCharacter';
import {
  ANIM,
  DIRECTIONS,
  FRAME,
  FRAME_COUNT,
  FRAME_H,
  FRAME_W,
  SHEET_H,
  SHEET_W,
  WALK_BOB,
  WALK_FPS,
  WALK_FRAMES,
  frameOrigin,
  textureKeyOf,
  type Direction,
} from './frames';

const TILT_RAD = (5 * Math.PI) / 180;
/** 앉으면 몸이 2px 내려간다 */
const SIT_DY = 2;

/** 프레임 번호 → 자세 */
function poseOf(index: number): Pose {
  const sit: Pose = { dir: 'down', legs: { kind: 'hidden' }, bodyDy: SIT_DY, headDy: 0, headTilt: 0 };
  if (index === FRAME.sitFront) return sit;
  if (index === FRAME.sitBack) return { ...sit, dir: 'up' };
  if (index === FRAME.nod) return { ...sit, headDy: 2 };
  if (index === FRAME.tilt) return { ...sit, headTilt: TILT_RAD };
  const dir = DIRECTIONS[Math.floor(index / (1 + WALK_FRAMES))] as Direction;
  const k = index % (1 + WALK_FRAMES);
  if (k === 0) {
    return { dir, legs: { kind: 'stand' }, bodyDy: 0, headDy: 0, headTilt: 0 };
  }
  const step = k - 1;
  return { dir, legs: { kind: 'walk', step }, bodyDy: WALK_BOB[step] ?? 0, headDy: 0, headTilt: 0 };
}

/**
 * 외형의 전체 프레임을 RenderTexture 하나에 그려 스프라이트시트로 등록한다.
 * 키는 `char-{hash}`이고, 같은 외형이면 다시 그리지 않는다. 반환값은 텍스처 키.
 */
export function buildCharacterTextures(scene: Phaser.Scene, appearance: CharacterAppearance): string {
  const key = textureKeyOf(appearance);
  const cached = scene.textures.exists(key);
  devLog(`[CHAR] texture key=${key} cached=${cached}`);
  if (cached) {
    return key;
  }
  const g = scene.make.graphics({}, false);
  for (let i = 0; i < FRAME_COUNT; i++) {
    const o = frameOrigin(i);
    drawCharacter(g, o.x, o.y, appearance, poseOf(i));
  }
  const rt = scene.make.renderTexture({ x: 0, y: 0, width: SHEET_W, height: SHEET_H }, false);
  rt.draw(g, 0, 0);
  const texture = rt.saveTexture(key);
  texture.render();
  for (let i = 0; i < FRAME_COUNT; i++) {
    const o = frameOrigin(i);
    texture.add(i, 0, o.x, o.y, FRAME_W, FRAME_H);
  }
  g.destroy();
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

/** 스프라이트 중심 기준 머리 꼭대기까지 (프레임 48px 중 머리 꼭대기 y=4) */
export const LABEL_OFFSET_Y = FRAME_H / 2 - 4 + 2;
