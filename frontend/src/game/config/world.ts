/** 마을 수치 (5-1 명세) */
export const TILE = 32;
export const MAP_TILES_W = 40;
export const MAP_TILES_H = 30;
export const MAP_WIDTH = TILE * MAP_TILES_W; // 1280
export const MAP_HEIGHT = TILE * MAP_TILES_H; // 960

export const VIEW_WIDTH = 960;
export const VIEW_HEIGHT = 640;

/** px/s */
export const PLAYER_SPEED = 160;
/** 플레이어 원형 몸체 지름 (충돌 박스도 같은 크기) */
export const PLAYER_SIZE = 24;

/** 문 중심에서 이 반경(px) 안이면 진입 가능 */
export const DOOR_RADIUS = 40;
/** ?from= 복귀 시 문 중심에서 아래로 띄우는 거리(px) */
export const SPAWN_BELOW_DOOR = 48;

/** 기본 스폰: 맵 하단 중앙 */
export const DEFAULT_SPAWN = { x: MAP_WIDTH / 2, y: MAP_HEIGHT - TILE * 2 } as const;

/** 길 (타일 단위 사각형). 스폰 → 아래 건물들 → MID → LARGE로 이어진다 */
export const ROADS: ReadonlyArray<{ tileX: number; tileY: number; widthTiles: number; heightTiles: number }> = [
  { tileX: 19, tileY: 7, widthTiles: 2, heightTiles: 23 }, // 중앙 세로길 (LARGE 문 ~ 맵 하단)
  { tileX: 4, tileY: 25, widthTiles: 33, heightTiles: 2 }, // 아래 가로길 (STARTUP·SME·SI 문 앞)
  { tileX: 9, tileY: 17, widthTiles: 11, heightTiles: 2 }, // 가운데 가로길 (MID 쪽 → 중앙 세로길)
  { tileX: 9, tileY: 13, widthTiles: 2, heightTiles: 4 }, // MID 문 → 가운데 가로길
  { tileX: 6, tileY: 19, widthTiles: 2, heightTiles: 6 }, // STARTUP 문 → 아래 가로길
  { tileX: 31, tileY: 19, widthTiles: 2, heightTiles: 6 }, // SI 문 → 아래 가로길
  { tileX: 24, tileY: 24, widthTiles: 2, heightTiles: 1 }, // SME 문 → 아래 가로길
];
