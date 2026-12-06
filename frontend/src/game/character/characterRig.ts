import type * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import { CHARACTER_FRAME, FOOT } from '../maps/collision';
import { LABEL_OFFSET_Y, applyCharacterAnimations, buildCharacterTextures } from './buildCharacterTextures';
import { ensureCharacterTexture } from './ensureCharacterTexture';
import { ANIM, DIRECTIONS, FRAME, FRAME_H, FRAME_W, type Direction } from './frames';
import type { CharacterAppearanceV2 } from './limezu/appearanceV2';
import { buildLimezuCharacterTexture } from './limezu/buildLimezuCharacterTexture';
import {
  LZ_FRAME,
  LZ_FRAME_H,
  LZ_FRAME_W,
  LZ_HEAD_TOP_Y,
  LZ_IDLE_FPS,
  LZ_STEPS,
  LZ_WALK_FPS,
} from './limezu/limezuFrames';
import { toProceduralLook } from './limezu/proceduralLook';

/**
 * 원점(앵커)은 발 아래끝에서 위로 10 논리 px — 예전 16×20 캐릭터의 중심과 같은 지점.
 * 그래서 프레임 크기가 달라도 스폰 위치·발 충돌 박스(footRectAt)·깊이 계산은 그대로 쓴다.
 */
export const ANCHOR_ABOVE_FEET = CHARACTER_FRAME.h / 2;

/** 텍스처 1개와 그 텍스처를 스프라이트에 붙이는 데 필요한 값 */
export interface CharacterRig {
  key: string;
  kind: 'limezu' | 'procedural';
  frameW: number;
  frameH: number;
  originX: number;
  originY: number;
  /** 앵커 → 머리 위 이름표 아래끝 (논리 px, 화면에서는 배율을 곱한다) */
  labelOffsetY: number;
  /** Arcade body.setOffset (프레임 기준, 발 박스는 예전 크기 10×6 그대로) */
  footOffset: { x: number; y: number };
  idleFrame: (dir: Direction) => number;
  sitFrontFrame: number;
  sitBackFrame: number;
}

function rigOf(kind: CharacterRig['kind'], key: string): CharacterRig {
  const limezu = kind === 'limezu';
  const frameW = limezu ? LZ_FRAME_W : FRAME_W;
  const frameH = limezu ? LZ_FRAME_H : FRAME_H;
  return {
    key,
    kind,
    frameW,
    frameH,
    originX: 0.5,
    originY: (frameH - ANCHOR_ABOVE_FEET) / frameH,
    labelOffsetY: limezu ? frameH - ANCHOR_ABOVE_FEET - LZ_HEAD_TOP_Y + 1 : LABEL_OFFSET_Y,
    footOffset: { x: (frameW - FOOT.w) / 2, y: frameH - FOOT.h },
    idleFrame: limezu ? (dir) => LZ_FRAME.idle(dir, 0) : (dir) => FRAME.idle(dir),
    sitFrontFrame: limezu ? LZ_FRAME.idle('down', 0) : FRAME.sitFront,
    sitBackFrame: limezu ? LZ_FRAME.idle('up', 0) : FRAME.sitBack,
  };
}

function reasonOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * v2 외형의 텍스처를 만든다. LimeZu 합성에 실패하면(부품 이미지 없음 등) `[CHAR] fallback=procedural reason=`을 남기고
 * 코드 생성(16×20) 캐릭터로 그린다 — 캐릭터가 투명 텍스처로 사라지지 않게 (5-1e 재발 방지).
 */
export function createCharacterRig(scene: Phaser.Scene, appearance: CharacterAppearanceV2): CharacterRig {
  try {
    return rigOf('limezu', buildLimezuCharacterTexture(scene, appearance));
  } catch (e) {
    devLog(`[CHAR] fallback=procedural reason=${reasonOf(e)}`);
    return rigOf('procedural', ensureCharacterTexture(scene, toProceduralLook(appearance), buildCharacterTextures));
  }
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * 스프라이트 로컬 애니메이션 (키는 예전과 같다: walk-{dir}, idle-{dir}, sit-front, sit-back, react-nod, react-tilt).
 * LimeZu: 앉기 앞·뒷모습이 없어 sit-front=idle-down, sit-back=idle-up (책상이 다리를 가린다). 반응은 idle 프레임 + tween(playReaction)
 */
export function applyRigAnimations(sprite: Phaser.GameObjects.Sprite, rig: CharacterRig): void {
  if (rig.kind === 'procedural') {
    applyCharacterAnimations(sprite, rig.key);
    return;
  }
  const define = (key: string, frames: number[], frameRate: number, repeat: number) => {
    sprite.anims.remove(key);
    sprite.anims.create({ key, frames: frames.map((frame) => ({ key: rig.key, frame })), frameRate, repeat });
  };
  const idle = (dir: Direction) => range(LZ_STEPS).map((s) => LZ_FRAME.idle(dir, s));
  for (const dir of DIRECTIONS) {
    define(ANIM.walk(dir), range(LZ_STEPS).map((s) => LZ_FRAME.walk(dir, s)), LZ_WALK_FPS, -1);
    define(ANIM.idle(dir), idle(dir), LZ_IDLE_FPS, -1);
  }
  define(ANIM.sitFront, idle('down'), LZ_IDLE_FPS, -1);
  define(ANIM.sitBack, idle('up'), LZ_IDLE_FPS, -1);
  define(ANIM.nod, idle('down'), LZ_IDLE_FPS, 0);
  define(ANIM.tilt, idle('down'), LZ_IDLE_FPS, 0);
}

/** 스프라이트에 rig를 붙인다: 텍스처·첫 프레임·원점·애니메이션 */
export function attachRig(sprite: Phaser.GameObjects.Sprite, rig: CharacterRig, frame: number = rig.idleFrame('down')): void {
  sprite.setTexture(rig.key, frame);
  sprite.setOrigin(rig.originX, rig.originY);
  applyRigAnimations(sprite, rig);
}

/** 반응 tween 크기 (논리 px / 도) */
export const REACTION = { nodDy: 2, tiltDeg: 5, ms: 140 } as const;

/**
 * 면접관 반응. 코드 생성 캐릭터는 전용 프레임 애니메이션, LimeZu는 idle 프레임에 tween
 * (끄덕임: 아래로 2px 두 번, 갸웃: 5° 기울였다 돌아옴). scale은 화면 배율
 */
export function playReaction(
  scene: Phaser.Scene,
  sprite: Phaser.GameObjects.Sprite,
  rig: CharacterRig,
  kind: 'nod' | 'tilt',
  scale: number,
): void {
  sprite.anims.play(kind === 'nod' ? ANIM.nod : ANIM.tilt);
  if (rig.kind === 'procedural') return;
  scene.tweens.killTweensOf(sprite);
  const baseY = sprite.y;
  if (kind === 'nod') {
    scene.tweens.add({
      targets: sprite,
      y: baseY + REACTION.nodDy * scale,
      duration: REACTION.ms,
      yoyo: true,
      repeat: 1,
      onComplete: () => sprite.setY(baseY),
    });
  } else {
    scene.tweens.add({
      targets: sprite,
      angle: REACTION.tiltDeg,
      duration: REACTION.ms * 2,
      yoyo: true,
      hold: 300,
      onComplete: () => sprite.setAngle(0),
    });
  }
}
