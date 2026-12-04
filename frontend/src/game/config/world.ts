/** 마을 수치 (5-1c: Kenney 16px 타일 × 3, 5-1d: 96×66 타일, 3×3 구역) */
export const SOURCE_TILE = 16;
export const TILE_SCALE = 3;
/** 화면상 타일 크기 */
export const TILE = SOURCE_TILE * TILE_SCALE; // 48

/** 구역 1칸 크기(타일)와 구역 사이 대로 폭(4차선) */
export const DISTRICT_W = 28;
export const DISTRICT_H = 18;
export const AVENUE = 4;
/** 맵 가장자리: 울타리 1칸 + 바깥 인도 1칸 */
export const MAP_MARGIN = 2;
export const DISTRICT_COLS = 3;
export const DISTRICT_ROWS = 3;

export const MAP_TILES_W = MAP_MARGIN * 2 + DISTRICT_COLS * DISTRICT_W + (DISTRICT_COLS - 1) * AVENUE; // 96
export const MAP_TILES_H = MAP_MARGIN * 2 + DISTRICT_ROWS * DISTRICT_H + (DISTRICT_ROWS - 1) * AVENUE; // 66
export const MAP_WIDTH = TILE * MAP_TILES_W; // 4608
export const MAP_HEIGHT = TILE * MAP_TILES_H; // 3168

/** 기본 화면 크기 (캔버스는 창 크기를 따르고, 이 값은 테스트·최소 기준) */
export const VIEW_WIDTH = 960;
export const VIEW_HEIGHT = 640;

/** px/s */
export const PLAYER_SPEED = 160;
/** 플레이어 발밑 충돌 폭 (px) */
export const PLAYER_SIZE = 24;

/** 문 중심에서 이 반경(px) 안이면 진입 가능 */
export const DOOR_RADIUS = 40;
/** ?from= 복귀 시 문 중심에서 아래로 띄우는 거리(px) */
export const SPAWN_BELOW_DOOR = 48;

export interface TileRect {
  tileX: number;
  tileY: number;
  widthTiles: number;
  heightTiles: number;
}

/** 구역 (col, row)의 왼쪽 위 타일 */
export function districtOrigin(col: number, row: number): { x: number; y: number } {
  return { x: MAP_MARGIN + col * (DISTRICT_W + AVENUE), y: MAP_MARGIN + row * (DISTRICT_H + AVENUE) };
}

/** 4차선 대로: 구역 사이 세로 2줄 + 가로 2줄. 울타리 안쪽 끝에서 끝까지 */
export const ROADS: readonly TileRect[] = [
  ...Array.from({ length: DISTRICT_COLS - 1 }, (_, i) => ({
    tileX: districtOrigin(i, 0).x + DISTRICT_W,
    tileY: 1,
    widthTiles: AVENUE,
    heightTiles: MAP_TILES_H - 2,
  })),
  ...Array.from({ length: DISTRICT_ROWS - 1 }, (_, i) => ({
    tileX: 1,
    tileY: districtOrigin(0, i).y + DISTRICT_H,
    widthTiles: MAP_TILES_W - 2,
    heightTiles: AVENUE,
  })),
];

/** 기본 스폰: 가운데 광장 분수 아래 (맵 가로 가운데) */
export const DEFAULT_SPAWN = {
  x: MAP_WIDTH / 2,
  y: (districtOrigin(1, 1).y + 13 + 0.5) * TILE,
} as const;
