/** 마을 수치 (5-1c: Kenney 16px 타일 × 3) */
export const SOURCE_TILE = 16;
export const TILE_SCALE = 3;
/** 화면상 타일 크기 */
export const TILE = SOURCE_TILE * TILE_SCALE; // 48
export const MAP_TILES_W = 40;
export const MAP_TILES_H = 30;
export const MAP_WIDTH = TILE * MAP_TILES_W; // 1920
export const MAP_HEIGHT = TILE * MAP_TILES_H; // 1440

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

/** 기본 스폰: 맵 하단 중앙 (광장 분수 아래) */
export const DEFAULT_SPAWN = { x: MAP_WIDTH / 2, y: MAP_HEIGHT - TILE * 2 } as const;

export interface TileRect {
  tileX: number;
  tileY: number;
  widthTiles: number;
  heightTiles: number;
}

/** 차도 (2차선 = 2타일 폭). 울타리(가장자리 1칸) 안쪽 격자: 세로 2줄 + 가로 2줄 */
export const ROADS: readonly TileRect[] = [
  { tileX: 9, tileY: 1, widthTiles: 2, heightTiles: 28 }, // 왼쪽 세로
  { tileX: 29, tileY: 1, widthTiles: 2, heightTiles: 28 }, // 오른쪽 세로
  { tileX: 1, tileY: 12, widthTiles: 38, heightTiles: 2 }, // 위 가로
  { tileX: 1, tileY: 21, widthTiles: 38, heightTiles: 2 }, // 아래 가로
];
