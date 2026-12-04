import { fnv1a } from '../../lib/hash';
import type { CharacterAppearance } from './CharacterAppearance';

/**
 * 스프라이트시트 한 칸: 16×20 논리 픽셀(외곽선 포함). 화면에서는 정수 배율(마을 ×3, 면접실 ×4)로 확대한다.
 * Kenney 16px 타일과 같은 도트 밀도.
 */
export const FRAME_W = 16;
export const FRAME_H = 20;
/** 머리 꼭대기 y (프레임 안) */
export const HEAD_TOP_Y = 1;
/** 앉으면 몸이 내려가는 픽셀 */
export const SIT_DY = 1;
/** 외곽선 색 */
export const OUTLINE_COLOR = 0x1f2937;
export const SHEET_COLUMNS = 8;

export const DIRECTIONS = ['down', 'left', 'right', 'up'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const WALK_FRAMES = 4;
export const WALK_FPS = 8;
/** 방향마다 idle 1 + walk 4 */
const FRAMES_PER_DIRECTION = 1 + WALK_FRAMES;

export const FRAME = {
  idle: (dir: Direction) => DIRECTIONS.indexOf(dir) * FRAMES_PER_DIRECTION,
  walk: (dir: Direction, step: number) => DIRECTIONS.indexOf(dir) * FRAMES_PER_DIRECTION + 1 + (step % WALK_FRAMES),
  sitFront: DIRECTIONS.length * FRAMES_PER_DIRECTION, // 20
  sitBack: DIRECTIONS.length * FRAMES_PER_DIRECTION + 1, // 21
  nod: DIRECTIONS.length * FRAMES_PER_DIRECTION + 2, // 22
  tilt: DIRECTIONS.length * FRAMES_PER_DIRECTION + 3, // 23
} as const;

export const FRAME_COUNT = FRAME.tilt + 1; // 24
export const SHEET_ROWS = Math.ceil(FRAME_COUNT / SHEET_COLUMNS);
export const SHEET_W = FRAME_W * SHEET_COLUMNS;
export const SHEET_H = FRAME_H * SHEET_ROWS;

export function frameOrigin(index: number): { x: number; y: number } {
  return { x: (index % SHEET_COLUMNS) * FRAME_W, y: Math.floor(index / SHEET_COLUMNS) * FRAME_H };
}

/** 애니메이션 키 (스프라이트 로컬 애니메이션이라 캐릭터마다 같은 키를 쓴다) */
export const ANIM = {
  walk: (dir: Direction) => `walk-${dir}`,
  idle: (dir: Direction) => `idle-${dir}`,
  sitFront: 'sit-front',
  sitBack: 'sit-back',
  nod: 'react-nod',
  tilt: 'react-tilt',
} as const;

/** 걷기 프레임별 몸 bob(논리 px, 아래로 +) */
export const WALK_BOB = [0, 1, 0, 1] as const;

/**
 * 외형 → 텍스처 키 `char-{hash}`. 이름은 텍스처에 그리지 않으므로(이름표는 Text) 키에 넣지 않는다.
 * FNV-1a 32bit.
 */
export function textureKeyOf(a: CharacterAppearance): string {
  const source = [a.skin, a.hairStyle, a.hairColor, a.outfit, a.accessory].join('|');
  return `char-${fnv1a(source).toString(16).padStart(8, '0')}`;
}
