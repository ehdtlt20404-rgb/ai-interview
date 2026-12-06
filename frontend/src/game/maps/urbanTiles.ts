/**
 * Kenney RPG Urban Pack 타일 카탈로그 (Tilemap/tilemap_packed.png: 16×16, 여백·간격 없음, 27열×18행 = 486칸).
 * 인덱스는 `/town?debugTiles=1`(개발 모드) 격자에서 직접 확인한 값만 쓴다. 인덱스 = 행 × 27 + 열.
 */

export const URBAN_SHEET = {
  /** public/ 기준 경로 */
  path: 'assets/kenney-rpg-urban/Tilemap/tilemap_packed.png',
  /** 로더 키: 타일셋 이미지 / 16×16 스프라이트시트(NPC) */
  imageKey: 'urban-tiles',
  sheetKey: 'urban-sheet',
  tileSize: 16,
  columns: 27,
  rows: 18,
} as const;

/** 3×3 조각 (가장자리·모서리). [위 3칸, 가운데 3칸, 아래 3칸] 왼→오 */
export type NineSlice = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

// ===== 바닥 =====

/** 인도 (밝은 회색 보도). 가장자리 칸은 도로 쪽에 경계석(진한 테두리)이 있다 */
export const SIDEWALK: NineSlice = [
  [8, 9, 10],
  [35, 36, 37],
  [62, 63, 64],
];
export const SIDEWALK_PLAIN = 36;

/** 잔디 (크림색 테두리 화단). 가운데 28이 테두리 없는 잔디 */
export const GRASS: NineSlice = [
  [0, 1, 2],
  [27, 28, 29],
  [54, 55, 56],
];
export const GRASS_PLAIN = 28;

/** 광장 보도블록 (베이지 타일, 보라 테두리) */
export const PLAZA: NineSlice = [
  [81, 82, 83],
  [108, 109, 110],
  [135, 136, 137],
];

/** 회색 타일 바닥 (모던 지구). 지붕 회색과 같은 조각이 위에서 보면 타일 바닥으로 보인다 */
export const GREY_FLOOR: NineSlice = [
  [89, 90, 91],
  [116, 117, 118],
  [143, 144, 145],
];

/** 차도 */
export const ROAD = {
  /** 무늬 없는 아스팔트 */
  plain: 441,
  /** 칸 아래 가장자리에 흰 선 (가로 도로 위 차선) */
  lineBottom: 460,
  /** 칸 위 가장자리에 흰 선 (가로 도로 아래 차선) */
  lineTop: 406,
  /** 칸 오른쪽 가장자리에 흰 선 (세로 도로 왼 차선) */
  lineRight: 463,
  /** 칸 왼쪽 가장자리에 흰 선 (세로 도로 오른 차선) */
  lineLeft: 461,
  /** 주차 P 표시 */
  parking: 442,
} as const;

/** 횡단보도. 가로 도로용은 세로 띠(위·가운데·아래), 세로 도로용은 가로 띠(왼·가운데·오른) */
export const CROSSWALK = {
  onHorizontalRoad: { top: 405, middle: 432, bottom: 459 },
  onVerticalRoad: { left: 434, middle: 435, right: 436 },
} as const;

/** 분수(물). 회색 테두리 */
export const WATER: NineSlice = [
  [170, 171, 172],
  [197, 198, 199],
  [224, 225, 226],
];

// ===== 건물 =====

/** 지붕 (위에서 본 옥상) */
export const ROOF_TAN: NineSlice = [
  [81, 82, 83],
  [108, 109, 110],
  [135, 136, 137],
];
export const ROOF_GREY: NineSlice = [
  [89, 90, 91],
  [116, 117, 118],
  [143, 144, 145],
];

/** 외벽 한 줄 = [왼쪽 끝, 가운데, 오른쪽 끝] */
type WallRow = readonly [number, number, number];
export interface WallStyle {
  /** 맨 윗줄 (처마 장식) */
  top: WallRow;
  /** 가운데 줄 */
  middle: WallRow;
  /** 층 구분 띠 */
  band: WallRow;
  /** 맨 아랫줄 (바닥 기단) */
  bottom: WallRow;
}

export const WALL_RED: WallStyle = {
  top: [20, 21, 22],
  middle: [74, 75, 76],
  band: [47, 48, 49],
  bottom: [101, 102, 103],
};
export const WALL_RED_PILLAR: WallStyle = {
  top: [17, 18, 19],
  middle: [71, 72, 73],
  band: [44, 45, 46],
  bottom: [98, 99, 100],
};
export const WALL_ORANGE: WallStyle = {
  top: [128, 129, 130],
  middle: [182, 183, 184],
  band: [155, 156, 157],
  bottom: [209, 210, 211],
};
export const WALL_ORANGE_PILLAR: WallStyle = {
  top: [125, 126, 127],
  middle: [179, 180, 181],
  band: [152, 153, 154],
  bottom: [206, 207, 208],
};

/** 문 (불투명, 벽 칸을 대신한다) */
export const DOOR = {
  glass: 255,
  glassWide: 256,
  glassTeal: 257,
  wood: 283,
  woodDouble: 284,
  glassDouble: 285,
  metalDouble: 339,
} as const;
export const DOOR_TILES: readonly number[] = Object.values(DOOR);

/** 닫힌 셔터 (흰 패널 + 회색 틀, 불투명). [왼, 가운데, 오른] — 창고 입구를 막는다. 문처럼 보이지 않게 문 타일과 다른 줄 */
export const SHUTTER = [359, 360, 361] as const;

/** 창문 (배경 투명, 벽 위에 겹친다) */
export const WINDOW = {
  creamSquare: 364,
  creamSmall: 363,
  creamWide: 391,
  creamTall: 338,
  greySquare: 445,
  greySmall: 444,
  greyWide: 472,
  greyTall: 446,
} as const;

/** 초록 차양 (투명 배경, 위 절반). [왼, 가운데, 오른] */
export const AWNING = [328, 329, 330] as const;

// ===== 자연 =====

/** 1×2 나무: [위(가림), 아래(충돌)] */
export const TREE = {
  big: [232, 259],
  small: [233, 260],
  bigPot: [232, 286],
  cypress: [237, 264],
  orangeBig: [313, 340],
  orangeSmall: [314, 341],
} as const satisfies Record<string, readonly [number, number]>;

/** 1칸 나무·덤불 */
export const BUSH = {
  round: 238,
  pine: 265,
  potted: 291,
  roundTree: 292,
  orangeSmall: 372,
} as const;

/** 꽃 화분 상자 (1×1, 충돌) */
export const FLOWERS = [276, 277, 302, 304] as const;

// ===== 소품 =====

/** 1×2 가로등: [위 등(가림), 아래 기둥(충돌)] */
export const LAMP = {
  street: [164, 191],
  double: [165, 192],
  lantern: [168, 195],
  green: [169, 196],
} as const satisfies Record<string, readonly [number, number]>;

/** 1×2 표지판 */
export const SIGNPOST = [167, 194] as const;

export const PROP = {
  benchWood: 381,
  benchSmall: 250,
  trashRed: 252,
  trashGrey: 253,
  bin: 279,
  hydrant: 251,
  mailbox: 306,
  cone: 307,
  bollard: 272,
  stoneBlock: 270,
} as const;

/** 공사장 바리케이드 (1칸, 충돌) */
export const BARRIER = {
  red: 221,
  redWide: 222,
  orange: 248,
  orangeWide: 249,
} as const;

/** 전깃줄 가로 한 칸 (지구 입구 아치 위, above) */
export const WIRE = 218;

/** 1×2 세로 주차 차량 (앞이 아래): [위, 아래] */
export const CAR = {
  orangeVan: [395, 422],
  orangeCar: [398, 425],
  greenCar: [399, 426],
  greenTruck: [400, 427],
  redCar: [449, 476],
  redVan: [452, 479],
} as const satisfies Record<string, readonly [number, number]>;

/** 철망 울타리 (모던·공장 지구 경계): 가로(왼 끝·가운데·오른 끝), 세로 */
export const MESH_FENCE = {
  left: 355,
  middle: 356,
  right: 357,
  vertical: 358,
} as const;

/** 문 앞 매트 (밝은 판석, deco 레이어 — 충돌 없음) */
export const DOOR_MAT = 298;

/** 나무 울타리: 가로(왼 끝·가운데·오른 끝), 세로 */
export const FENCE = {
  left: 382,
  middle: 383,
  right: 384,
  vertical: 385,
} as const;

// ===== 사람 (NPC) =====

/**
 * 사람 6명. 각자 4열(왼쪽 보기·앞·뒤·왼쪽 보기 변형) × 3행(서기·걷기 A·걷기 B).
 * 기준 칸 = 서기 왼쪽 보기. 오른쪽은 왼쪽 프레임을 좌우 반전해서 쓴다 (원본 4번째 열도 왼쪽을 본다).
 */
export const PEOPLE = [23, 104, 185, 266, 347, 428] as const;
export const PERSON_FRAME = {
  side: 0,
  front: 1,
  back: 2,
  /** 다음 행(걷기 프레임)까지 간격 */
  row: URBAN_SHEET.columns,
} as const;
