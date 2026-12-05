/** 마을 수치 (5-1c: Kenney 16px 타일 × 3, 마을 128×78 타일) */
export const SOURCE_TILE = 16;
export const TILE_SCALE = 3;
/** 화면상 타일 크기 */
export const TILE = SOURCE_TILE * TILE_SCALE; // 48

/** 마을 크기(타일). 5-1h: 도시형 — 지형·도로망은 지역 프리셋으로 만든다 (city/) */
export const MAP_TILES_W = 128;
export const MAP_TILES_H = 78;
export const MAP_WIDTH = TILE * MAP_TILES_W; // 6144
export const MAP_HEIGHT = TILE * MAP_TILES_H; // 3744

/** 기본 화면 크기 (캔버스는 창 크기를 따르고, 이 값은 테스트·최소 기준) */
export const VIEW_WIDTH = 960;
export const VIEW_HEIGHT = 640;

/** px/s */
export const PLAYER_SPEED = 160;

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
