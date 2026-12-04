import type { CharacterAppearance } from './CharacterAppearance';

/** 스프라이트시트 한 칸 (캐릭터 높이 40px + 위쪽 여유·그림자) */
export const FRAME_W = 32;
export const FRAME_H = 48;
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

/** 걷기 프레임별 몸 bob(px, 아래로 +) */
export const WALK_BOB = [1, 0, 1, 0] as const;

/**
 * 외형 → 텍스처 키 `char-{hash}`. 이름은 텍스처에 그리지 않으므로(이름표는 Text) 키에 넣지 않는다.
 * FNV-1a 32bit.
 */
export function textureKeyOf(a: CharacterAppearance): string {
  const source = [a.skin, a.hairStyle, a.hairColor, a.outfit, a.accessory].join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `char-${hash.toString(16).padStart(8, '0')}`;
}
