import type { Direction } from '../frames';

/** LimeZu 잘라낸 시트: 16×32 프레임, 24열 × 3행 (docs/assets-limezu.md) */
export const LZ_FRAME_W = 16;
export const LZ_FRAME_H = 32;
export const LZ_COLUMNS = 24;
export const LZ_ROWS = 3;
export const LZ_SHEET_W = LZ_FRAME_W * LZ_COLUMNS;
export const LZ_SHEET_H = LZ_FRAME_H * LZ_ROWS;
export const LZ_FRAME_COUNT = LZ_COLUMNS * LZ_ROWS;
/** 방향마다 프레임 수 (idle·walk 모두) */
export const LZ_STEPS = 6;
/** 시트 안 방향 순서: 오른쪽, 위, 왼쪽, 아래 */
const LZ_DIR_ORDER: Record<Direction, number> = { right: 0, up: 1, left: 2, down: 3 };
/** 머리 꼭대기 y (프레임 안, 헤어 포함 대략) */
export const LZ_HEAD_TOP_Y = 10;

const ROW = { still: 0, idle: 1, walk: 2 } as const;

export const LZ_FRAME = {
  still: (dir: Direction) => ROW.still * LZ_COLUMNS + LZ_DIR_ORDER[dir],
  idle: (dir: Direction, step: number) => ROW.idle * LZ_COLUMNS + LZ_DIR_ORDER[dir] * LZ_STEPS + (step % LZ_STEPS),
  walk: (dir: Direction, step: number) => ROW.walk * LZ_COLUMNS + LZ_DIR_ORDER[dir] * LZ_STEPS + (step % LZ_STEPS),
} as const;

export function lzFrameOrigin(index: number): { x: number; y: number } {
  return { x: (index % LZ_COLUMNS) * LZ_FRAME_W, y: Math.floor(index / LZ_COLUMNS) * LZ_FRAME_H };
}

export const LZ_WALK_FPS = 10;
export const LZ_IDLE_FPS = 6;
