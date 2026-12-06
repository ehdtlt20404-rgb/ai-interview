import { type CompanyDomain, type CompanyTier } from '../../api/types';
import { type BuildingConfig } from '../config/buildings';
import { TILE, type TileRect } from '../config/world';
import { doorTile } from '../logic/geometry';
import { isBlockingTerrain, type TerrainMask } from './city/terrain';
import type { BuildingTheme } from './themes';
import {
  AWNING,
  BUSH,
  CAR,
  CROSSWALK,
  DOOR,
  DOOR_MAT,
  FENCE,
  GRASS,
  GRASS_PLAIN,
  GREY_FLOOR,
  PLAZA,
  PROP,
  ROAD,
  SHUTTER,
  ROOF_GREY,
  ROOF_TAN,
  SIDEWALK,
  TREE,
  WALL_ORANGE,
  WALL_ORANGE_PILLAR,
  WALL_RED,
  WALL_RED_PILLAR,
  WATER,
  WINDOW,
  WIRE,
  type NineSlice,
  type WallStyle,
} from './urbanTiles';

/**
 * 마을 레이아웃 (Tiled 없이 코드로). 5-1h: 도시형 — regionLayout.ts의 buildRegionLayout이
 * 지형 → 도로망 → 블록·필지 → 회사·일반 건물 → 소품 순서로 만든다 (모두 순수 함수, 시드 고정).
 * 이 파일은 레이아웃 타입, 레이어 합성(composeTown), 배치 검사(validateLayout)
 */

export type LayerName = 'ground' | 'deco' | 'objects' | 'detail' | 'above';
/** 아래 → 위 그리는 순서. ground·deco는 캐릭터 아래, objects는 충돌, detail은 창문·차양, above는 캐릭터를 가린다 */
export const LAYER_ORDER: readonly LayerName[] = ['ground', 'deco', 'objects', 'detail', 'above'];

export const EMPTY = -1;

// ===== 건물 모양 =====

export interface BuildingStyle {
  roof: NineSlice;
  /** 지붕 줄 수 (나머지는 외벽) */
  roofRows: number;
  wall: WallStyle;
  /** 문 타일. null이면 문을 그리지 않는다 (일반 건물: 들어갈 수 없다) */
  door: number | null;
  /** 문이 없을 때 입구 자리: shutter = 닫힌 셔터(창고), 없으면 벽 */
  entrance?: 'shutter';
  window: number;
  /** 맨 윗벽에 창문 대신 차양 */
  awning?: boolean;
}

const TIER_STYLES: Record<CompanyTier, BuildingStyle> = {
  STARTUP: { roof: ROOF_TAN, roofRows: 2, wall: WALL_ORANGE, door: DOOR.wood, window: WINDOW.creamSquare, awning: true },
  SME: { roof: ROOF_GREY, roofRows: 2, wall: WALL_RED, door: DOOR.glass, window: WINDOW.creamSmall },
  SI: { roof: ROOF_GREY, roofRows: 2, wall: WALL_ORANGE_PILLAR, door: DOOR.glassWide, window: WINDOW.greySquare },
  MID: { roof: ROOF_TAN, roofRows: 3, wall: WALL_RED_PILLAR, door: DOOR.metalDouble, window: WINDOW.creamWide },
  LARGE: { roof: ROOF_GREY, roofRows: 3, wall: WALL_RED, door: DOOR.glassDouble, window: WINDOW.greyTall },
};

/** 규모별 기본 모양에 분야 테마를 입힌다 */
export function styleFor(theme: BuildingTheme, tier: CompanyTier): BuildingStyle {
  const base = TIER_STYLES[tier];
  switch (theme) {
    case 'modern':
      return {
        ...base,
        roof: ROOF_GREY,
        window: tier === 'LARGE' ? WINDOW.greyTall : tier === 'MID' ? WINDOW.greyWide : WINDOW.greySquare,
        door: tier === 'SME' ? DOOR.glassTeal : base.door,
        awning: false,
      };
    case 'factory':
      return { ...base, roof: ROOF_GREY, wall: WALL_ORANGE_PILLAR, door: DOOR.metalDouble, window: WINDOW.greySmall, awning: false };
    case 'cafe':
      return { ...base, roof: ROOF_TAN, wall: tier === 'LARGE' ? WALL_RED : WALL_ORANGE, window: WINDOW.creamSquare, awning: true };
    case 'garden':
      return { ...base, roof: ROOF_TAN, window: tier === 'LARGE' ? WINDOW.creamTall : WINDOW.creamSquare };
    default:
      return base;
  }
}

/**
 * 일반 건물 종류 (5-1i: 아파트·창고·주택). 진입 불가라 문 타일을 그리지 않는다 — "문이 있으면 들어갈 수 있다".
 * 창고는 닫힌 셔터, 아파트·주택은 입구 자리도 벽. 회사 건물과 섞이지 않게 회색 톤(FILLER_TINT)을 입힌다
 */
export type FillerKind = 'apartment' | 'warehouse' | 'house';

export const FILLER_KINDS: readonly FillerKind[] = ['apartment', 'warehouse', 'house'];

export const FILLER_STYLES: Record<FillerKind, BuildingStyle> = {
  apartment: { roof: ROOF_GREY, roofRows: 2, wall: WALL_RED_PILLAR, door: null, window: WINDOW.creamWide },
  warehouse: { roof: ROOF_GREY, roofRows: 1, wall: WALL_ORANGE_PILLAR, door: null, entrance: 'shutter', window: WINDOW.greySmall },
  house: { roof: ROOF_TAN, roofRows: 2, wall: WALL_ORANGE, door: null, window: WINDOW.creamSmall },
};

/**
 * 일반 건물 색조 (타일 곱하기 색). Kenney 팩의 외벽은 빨강·주황 벽돌 두 계열뿐이라 회사와 같은 타일을 쓰되
 * 회색으로 눌러 "배경 건물"로 보이게 한다. 회사 건물은 원래 색 그대로
 */
export const FILLER_TINT: Record<FillerKind, number> = {
  apartment: 0xa9b1c2,
  warehouse: 0xa3a3a3,
  house: 0xb9b2a6,
};

/** 배치된 회사 건물: 위치·회사 id + 동네·모양 */
export interface PlacedBuilding extends BuildingConfig {
  /** 동네 id (같은 분야 회사 무리) */
  neighborhood: string;
  domain: CompanyDomain;
  style: BuildingStyle;
}

/** 일반 건물: 충돌은 회사 건물과 같고 문·진입·간판은 없다 */
export interface FillerBuilding extends TileRect {
  kind: FillerKind;
  style: BuildingStyle;
}

// ===== 소품 =====

/**
 * 배치 물체 종류. 충돌 박스는 타일 인덱스가 아니라 이 종류로 정한다 (collision.ts의 collisionBoxFor)
 * - building·filler_building: 외곽 전체 / terrain: 물·숲·언덕 칸 전체 / tree: 밑동 1×1 / fence: 울타리·분수, 타일 전체
 * - lamp·sign: 기둥 바닥 0.5×0.5 / bench·planter·trash·mailbox: 1×1 / car: 차체 전체 / decor: 충돌 없음
 */
export type ObjectKind =
  | 'building'
  | 'filler_building'
  | 'terrain'
  | 'tree'
  | 'fence'
  | 'lamp'
  | 'bench'
  | 'planter'
  | 'trash'
  | 'mailbox'
  | 'car'
  | 'sign'
  | 'decor';

export const OBJECT_KINDS: readonly ObjectKind[] = [
  'building',
  'filler_building',
  'terrain',
  'tree',
  'fence',
  'lamp',
  'bench',
  'planter',
  'trash',
  'mailbox',
  'car',
  'sign',
  'decor',
];

/** 소품 이름 → 종류 */
const PROP_KIND = {
  lamp: 'lamp',
  pillar: 'fence',
  fence: 'fence',
  barrier: 'fence',
  block: 'fence',
  bollard: 'sign',
  cone: 'sign',
  signpost: 'sign',
  busstop: 'sign',
  plant: 'planter',
  bush: 'planter',
  bench: 'bench',
  trash: 'trash',
  mailbox: 'mailbox',
  tree: 'tree',
  car: 'car',
  // 꽃 화분은 바닥보다 솟은 상자 → 보이는 물체라 1×1로 막는다
  flowers: 'planter',
} as const satisfies Record<string, ObjectKind>;
export type PropName = keyof typeof PROP_KIND;

/** 소품 1개. tiles는 위 → 아래, 기준(x, y)은 맨 아래 칸 */
export interface Prop {
  name: PropName;
  kind: ObjectKind;
  x: number;
  y: number;
  tiles: readonly number[];
  /** 그리기만 정한다 (충돌은 kind). tall: 위 칸은 above(캐릭터를 가림) / solid: objects */
  mode: 'tall' | 'solid';
}

const prop = (name: PropName, x: number, y: number, tiles: readonly number[], mode: Prop['mode']): Prop => ({
  name,
  kind: PROP_KIND[name],
  x,
  y,
  tiles,
  mode,
});
export const tall = (name: PropName, x: number, y: number, tiles: readonly number[]): Prop => prop(name, x, y, tiles, 'tall');
export const solid = (name: PropName, x: number, y: number, tiles: readonly number[]): Prop => prop(name, x, y, tiles, 'solid');
export const pot = (x: number, y: number, tile: number): Prop => prop('flowers', x, y, [tile], 'solid');

/** 그림자를 드리우는 소품 (나무·차) */
export const SHADOW_PROPS: ReadonlySet<string> = new Set(['tree', 'car']);

// ===== 레이아웃 =====

export type FloorKind = 'grass' | 'plaza' | 'grey' | 'asphalt';
export interface Floor {
  rect: TileRect;
  kind: FloorKind;
}

export interface NpcRoute {
  /** 웨이포인트(타일). 이웃끼리는 같은 행 또는 같은 열 */
  points: ReadonlyArray<readonly [number, number]>;
  /** 마지막 → 처음도 이어지는지 */
  closed: boolean;
  /** 이 길을 걷는 사람 수 */
  walkers: number;
}

/** 지도 위 글자 (동네 이름표, 광장 표지판, 정류장). x·y는 타일 좌표, 글자 아래 가운데 기준 */
export interface MapLabel {
  x: number;
  y: number;
  text: string;
  kind: 'district' | 'town' | 'direction' | 'bus';
}

/** 차를 세울 수 있는 칸 (1×2 세로 차의 아래 칸). curb: 세로 대로 가장자리 주차 차선 / lot: 주차장(P) */
export interface ParkingSlot {
  x: number;
  y: number;
  kind: 'curb' | 'lot';
}

/** 버스 정류장 (광장 입구, E → 지역 선택). tile = 표지판 기둥 칸, stand = 진입 판정 중심(px, 표지판 앞) */
export interface BusStop {
  tile: readonly [number, number];
  stand: { x: number; y: number };
}

/** 필지 (레이아웃에 남기는 것: 동네 판정·로그·테스트) */
export interface LayoutLot {
  kind: 'company' | 'filler' | 'park' | 'parking' | 'square';
  rect: TileRect;
  block: number;
  street: boolean;
  companyId: string | null;
}

/** 동네: 이웃 필지에 모인 같은 분야 회사 무리. 이름표는 무리 가운데 */
export interface Neighborhood {
  id: string;
  label: string;
  domain: CompanyDomain;
  companyIds: readonly string[];
  /** 회사 건물을 감싸는 사각형 (+2칸) */
  rect: TileRect;
  center: readonly [number, number];
}

export interface TownLayout {
  /** 지역 id·이름 (월드맵·로그) */
  regionId: string;
  name: string;
  width: number;
  height: number;
  /** 기본 스폰(px): 광장 분수 아래 */
  spawn: { x: number; y: number };
  busStop: BusStop;
  /** 지형 (행 문자열: '.' 땅 '~' 물 'T' 숲 '^' 언덕 's' 해변) */
  terrain: TerrainMask;
  roads: readonly TileRect[];
  /** 블록 (둘레 인도 포함) */
  blocks: readonly TileRect[];
  lots: readonly LayoutLot[];
  plaza: TileRect;
  parkingSlots: readonly ParkingSlot[];
  floors: readonly Floor[];
  fountains: readonly TileRect[];
  buildings: readonly PlacedBuilding[];
  fillers: readonly FillerBuilding[];
  props: readonly Prop[];
  /** above 레이어 장식 (충돌 없음) */
  wires: ReadonlyArray<readonly [number, number]>;
  npcRoutes: readonly NpcRoute[];
  labels: readonly MapLabel[];
  neighborhoods: readonly Neighborhood[];
}

const inRect = (x: number, y: number, r: TileRect) =>
  x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;

/** 세로 대로 가장자리 차선의 주차 칸 (교차로·횡단보도 앞뒤 2칸은 비운다). 가로 대로는 세로 차가 가운데 차선을 넘어가서 두지 않는다 */
export function curbSlots(roads: readonly TileRect[]): ParkingSlot[] {
  const vertical = roads.filter((r) => r.heightTiles > r.widthTiles);
  const horizontal = roads.filter((r) => r.widthTiles > r.heightTiles);
  const nearCrossing = (y: number) => horizontal.some((h) => y >= h.tileY - 3 && y <= h.tileY + h.heightTiles + 2);
  const slots: ParkingSlot[] = [];
  for (const r of vertical) {
    for (const x of [r.tileX, r.tileX + r.widthTiles - 1]) {
      for (let y = r.tileY + 2; y <= r.tileY + r.heightTiles - 1; y += 3) {
        if (nearCrossing(y) || nearCrossing(y - 1)) continue;
        slots.push({ x, y, kind: 'curb' });
      }
    }
  }
  return slots;
}

/** 주차 칸에만 차를 세운다 (한 칸 건너 하나씩 — 빈 칸에는 P가 보인다) */
export function carsOn(slots: readonly ParkingSlot[]): Prop[] {
  const cars = Object.values(CAR);
  return slots.filter((_, i) => i % 2 === 0).map((s, i) => solid('car', s.x, s.y, cars[i % cars.length]!));
}

// ===== 합성 =====

export interface TownMap {
  width: number;
  height: number;
  layers: Record<LayerName, number[][]>;
}

const grid = (w: number, h: number): number[][] => Array.from({ length: h }, () => new Array<number>(w).fill(EMPTY));

/** 9조각을 사각형에 깐다 */
function paintNineSlice(layer: number[][], r: TileRect, nine: NineSlice): void {
  for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) {
    const row = y === r.tileY ? 0 : y === r.tileY + r.heightTiles - 1 ? 2 : 1;
    for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) {
      const col = x === r.tileX ? 0 : x === r.tileX + r.widthTiles - 1 ? 2 : 1;
      layer[y]![x] = nine[row]![col]!;
    }
  }
}

function pick3(row: readonly [number, number, number], i: number, n: number): number {
  return i === 0 ? row[0] : i === n - 1 ? row[2] : row[1];
}

/** 외벽 f줄의 종류: 위·(가운데/띠 반복)·아래 */
function facadeRowKind(i: number, f: number): keyof WallStyle {
  if (i === 0) return 'top';
  if (i === f - 1) return 'bottom';
  return i % 2 === 1 ? 'middle' : 'band';
}

/** 건물 1채를 레이어에 그린다. 맨 윗줄 지붕은 above(뒤로 지나가면 가림), 나머지는 objects(충돌) */
function paintBuilding(layers: Record<LayerName, number[][]>, b: TileRect, style: BuildingStyle): void {
  const { tileX, tileY, widthTiles: w, heightTiles: h } = b;
  const roofRows = Math.min(style.roofRows, h - 1);
  const facadeRows = h - roofRows;
  const door = doorTile(b);
  for (let r = 0; r < h; r++) {
    const y = tileY + r;
    for (let c = 0; c < w; c++) {
      const x = tileX + c;
      let tile: number;
      if (r < roofRows) {
        const sliceRow = r === 0 ? 0 : r === roofRows - 1 ? 2 : 1;
        tile = pick3(style.roof[sliceRow]!, c, w);
      } else {
        const kind = facadeRowKind(r - roofRows, facadeRows);
        tile = pick3(style.wall[kind], c, w);
        const inner = c > 0 && c < w - 1;
        const bottomRow = y === door.tileY;
        if (style.door !== null && x === door.tileX && bottomRow) {
          tile = style.door;
        } else if (style.door === null && style.entrance === 'shutter' && bottomRow && Math.abs(x - door.tileX) <= 1 && inner) {
          // 창고: 문 자리와 양옆(벽 끝 제외)에 닫힌 셔터
          tile = x < door.tileX ? SHUTTER[0] : x > door.tileX ? SHUTTER[2] : SHUTTER[1];
        } else if (r === roofRows && style.awning) {
          layers.detail[y]![x] = pick3(AWNING, c, w);
        } else if (inner && kind !== 'band') {
          layers.detail[y]![x] = style.window;
        }
      }
      if (r === 0) {
        layers.above[y]![x] = tile;
      } else {
        layers.objects[y]![x] = tile;
      }
    }
  }
}

/** 인도 경계석: 도로에 닿은 쪽에 테두리가 있는 조각을 고른다 */
function sidewalkTile(isRoad: (x: number, y: number) => boolean, x: number, y: number): number {
  const up = isRoad(x, y - 1);
  const down = isRoad(x, y + 1);
  const left = isRoad(x - 1, y);
  const right = isRoad(x + 1, y);
  const row = up ? 0 : down ? 2 : 1;
  const col = left ? 0 : right ? 2 : 1;
  return SIDEWALK[row]![col]!;
}

const FLOOR_TILES: Record<Exclude<FloorKind, 'asphalt'>, NineSlice> = { grass: GRASS, plaza: PLAZA, grey: GREY_FLOOR };

/** 물가: 물이 아닌 쪽에 테두리 (분수와 같은 9조각) */
function waterTile(isWater: (x: number, y: number) => boolean, x: number, y: number): number {
  const row = !isWater(x, y - 1) ? 0 : !isWater(x, y + 1) ? 2 : 1;
  const col = !isWater(x - 1, y) ? 0 : !isWater(x + 1, y) ? 2 : 1;
  return WATER[row]![col]!;
}

/** 해변 모래 (광장 베이지 타일 가운데) */
export const BEACH_TILE = PLAZA[1]![1]!;
/** 숲: 칸마다 나무 줄기·덤불을 번갈아 (위 칸 잎은 above) */
const FOREST_TILES = [TREE.big[1], BUSH.pine, TREE.cypress[1], BUSH.round] as const;
const FOREST_LEAVES = [TREE.big[0], TREE.cypress[0]] as const;
/** 언덕: 바위·둥근 덤불 */
const HILL_TILES = [PROP.stoneBlock, BUSH.roundTree, BUSH.round, PROP.stoneBlock, BUSH.orangeSmall] as const;

/** 레이아웃 → 레이어 5장 (순수 함수, Phaser 없음). 그림만 만든다 — 충돌은 collision.ts */
export function composeTown(layout: TownLayout): TownMap {
  const { width: W, height: H, terrain } = layout;
  const layers: Record<LayerName, number[][]> = {
    ground: grid(W, H),
    deco: grid(W, H),
    objects: grid(W, H),
    detail: grid(W, H),
    above: grid(W, H),
  };
  const roadAt = grid(W, H);
  layout.roads.forEach((r) => {
    for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) {
      for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) roadAt[y]![x] = roadAt[y]![x] === EMPTY ? 1 : 2;
    }
  });
  const isRoad = (x: number, y: number) => (roadAt[y]?.[x] ?? EMPTY) !== EMPTY;
  const isIntersection = (x: number, y: number) => roadAt[y]?.[x] === 2;
  const code = (x: number, y: number) => terrain[y]?.[x];
  const isWater = (x: number, y: number) => code(x, y) === '~' || code(x, y) === undefined;
  const inBlock = (x: number, y: number) => layout.blocks.some((b) => inRect(x, y, b));
  const nearTerrain = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isBlockingTerrain(code(x + dx, y + dy))) return true;
    return false;
  };

  // 바닥: 지형 / 인도(경계석 자동) / 도로(가운데 점선)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = code(x, y);
      if (!isRoad(x, y)) {
        if (c === '~') layers.ground[y]![x] = waterTile(isWater, x, y);
        else if (c === 'T' || c === '^') layers.ground[y]![x] = GRASS_PLAIN;
        else if (c === 's') layers.ground[y]![x] = BEACH_TILE;
        // 지형과 맞닿은 땅(블록 밖)은 풀밭으로 넘어간다
        else if (nearTerrain(x, y) && !inBlock(x, y)) layers.ground[y]![x] = GRASS_PLAIN;
        else layers.ground[y]![x] = sidewalkTile(isRoad, x, y);
        continue;
      }
      let tile: number = ROAD.plain;
      if (!isIntersection(x, y)) {
        const road = layout.roads.find((r) => inRect(x, y, r))!;
        const horizontal = road.widthTiles > road.heightTiles;
        if (horizontal && x % 2 === 0) {
          const mid = road.tileY + road.heightTiles / 2;
          if (y === mid - 1) tile = ROAD.lineBottom;
          else if (y === mid) tile = ROAD.lineTop;
        } else if (!horizontal && y % 2 === 0) {
          const mid = road.tileX + road.widthTiles / 2;
          if (x === mid - 1) tile = ROAD.lineRight;
          else if (x === mid) tile = ROAD.lineLeft;
        }
      }
      layers.ground[y]![x] = tile;
    }
  }

  // 숲·언덕 (막힘): 무늬는 좌표로 정해 같은 마을은 같게 그린다
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (isRoad(x, y)) continue;
      const c = code(x, y);
      const k = (x * 7 + y * 13) % 997;
      if (c === 'T') {
        layers.objects[y]![x] = FOREST_TILES[k % FOREST_TILES.length]!;
        if ((x + y) % 2 === 0 && code(x, y - 1) === 'T') layers.above[y - 1]![x] = FOREST_LEAVES[k % FOREST_LEAVES.length]!;
      } else if (c === '^') {
        layers.objects[y]![x] = HILL_TILES[k % HILL_TILES.length]!;
      }
    }
  }

  // 횡단보도: 교차로에 붙은 도로 칸
  for (const v of layout.roads.filter((r) => r.heightTiles > r.widthTiles)) {
    for (const h of layout.roads.filter((r) => r.widthTiles > r.heightTiles)) {
      for (const y of [h.tileY - 1, h.tileY + h.heightTiles]) {
        for (let x = v.tileX; x < v.tileX + v.widthTiles; x++) {
          if (isRoad(x, y) && !isIntersection(x, y) && isIntersection(x, y === h.tileY - 1 ? y + 1 : y - 1)) {
            const i = x - v.tileX;
            const cw = CROSSWALK.onVerticalRoad;
            layers.deco[y]![x] = i === 0 ? cw.left : i === v.widthTiles - 1 ? cw.right : cw.middle;
          }
        }
      }
      for (const x of [v.tileX - 1, v.tileX + v.widthTiles]) {
        for (let y = h.tileY; y < h.tileY + h.heightTiles; y++) {
          if (isRoad(x, y) && !isIntersection(x, y) && isIntersection(x === v.tileX - 1 ? x + 1 : x - 1, y)) {
            const i = y - h.tileY;
            const cw = CROSSWALK.onHorizontalRoad;
            layers.deco[y]![x] = i === 0 ? cw.top : i === h.heightTiles - 1 ? cw.bottom : cw.middle;
          }
        }
      }
    }
  }

  for (const f of layout.floors) {
    if (f.kind === 'asphalt') {
      for (let y = f.rect.tileY; y < f.rect.tileY + f.rect.heightTiles; y++) {
        for (let x = f.rect.tileX; x < f.rect.tileX + f.rect.widthTiles; x++) layers.ground[y]![x] = ROAD.plain;
      }
    } else {
      paintNineSlice(layers.ground, f.rect, FLOOR_TILES[f.kind]);
    }
  }
  // 주차 칸 P
  for (const s of layout.parkingSlots) layers.ground[s.y]![s.x] = ROAD.parking;
  for (const f of layout.fountains) paintNineSlice(layers.objects, f, WATER);

  for (const b of layout.buildings) {
    paintBuilding(layers, b, b.style);
    // 문 앞 1칸 매트 (회사 건물만 — 일반 건물은 들어갈 수 없다)
    const d = doorTile(b);
    layers.deco[d.tileY + 1]![d.tileX] = DOOR_MAT;
  }
  for (const f of layout.fillers) paintBuilding(layers, f, f.style);

  for (const p of layout.props) {
    const n = p.tiles.length;
    p.tiles.forEach((tile, i) => {
      const y = p.y - (n - 1 - i);
      const layer: LayerName = p.mode === 'tall' && i < n - 1 ? 'above' : 'objects';
      layers[layer][y]![p.x] = tile;
    });
  }
  for (const [x, y] of layout.wires) layers.above[y]![x] = WIRE;

  // 맵 테두리 울타리: 땅·해변에 닿은 곳만 그린다 (물·숲 위는 지형이 막는다)
  const fenceAt = (x: number, y: number, tile: number) => {
    if (!isBlockingTerrain(code(x, y))) layers.objects[y]![x] = tile;
  };
  for (let x = 0; x < W; x++) {
    const tile = x === 0 ? FENCE.left : x === W - 1 ? FENCE.right : FENCE.middle;
    fenceAt(x, 0, tile);
    fenceAt(x, H - 1, tile);
  }
  for (let y = 1; y < H - 1; y++) {
    fenceAt(0, y, FENCE.vertical);
    fenceAt(W - 1, y, FENCE.vertical);
  }

  return { width: W, height: H, layers };
}

/** 인도 바닥(경계석 포함)인지 */
export function isSidewalk(map: TownMap, x: number, y: number): boolean {
  const t = map.layers.ground[y]?.[x];
  return t !== undefined && SIDEWALK.some((row) => row.includes(t));
}

export interface LayoutReport {
  cars: number;
  slots: number;
  invalid: number;
}

const CROSSWALK_TILES: ReadonlySet<number> = new Set([
  ...Object.values(CROSSWALK.onHorizontalRoad),
  ...Object.values(CROSSWALK.onVerticalRoad),
]);

/** 차 칸이 왜 안 되는지 (괜찮으면 null): 인도·횡단보도·교차로·차로 가운데 */
function carCellProblem(layout: TownLayout, map: TownMap, x: number, y: number): string | null {
  if (isSidewalk(map, x, y)) return 'sidewalk';
  if (CROSSWALK_TILES.has(map.layers.deco[y]?.[x] ?? EMPTY)) return 'crosswalk';
  const roads = layout.roads.filter((r) => inRect(x, y, r));
  if (roads.length > 1) return 'intersection';
  const road = roads[0];
  if (road) {
    const horizontal = road.widthTiles > road.heightTiles;
    const lane = horizontal ? y - road.tileY : x - road.tileX;
    const lanes = horizontal ? road.heightTiles : road.widthTiles;
    if (lane !== 0 && lane !== lanes - 1) return 'lane center';
  }
  return null;
}

/**
 * 배치 검사 (어기면 예외, 통과하면 개수 — invalid는 항상 0):
 * - 차는 주차 칸에만, 차체가 인도·횡단보도·교차로·차로 가운데와 겹치지 않게
 * - 회사·일반 건물은 땅 위(도로·지형 아님), 서로 겹치지 않게
 * - 회사 문 앞 칸은 걸을 수 있는 인도(소품·분수·건물·지형·도로 아님)
 * - 버스 정류장 앞 칸은 비어 있게
 */
export function validateLayout(layout: TownLayout, map: TownMap = composeTown(layout)): LayoutReport {
  const problems: string[] = [];
  const slotAt = new Set(layout.parkingSlots.map((s) => `${s.x},${s.y}`));
  const cars = layout.props.filter((p) => p.kind === 'car');
  for (const car of cars) {
    const where = `car ${car.x},${car.y}`;
    if (!slotAt.has(`${car.x},${car.y}`)) problems.push(`${where}: not on parking slot`);
    car.tiles.forEach((_, i) => {
      const y = car.y - (car.tiles.length - 1 - i);
      const problem = carCellProblem(layout, map, car.x, y);
      if (problem) problems.push(`${where}: ${problem} at ${car.x},${y}`);
    });
  }
  // 소품(막히는 칸)·분수가 차지한 칸
  const blocked = new Set<string>();
  for (const p of layout.props) {
    const cells = p.mode === 'tall' ? [p.y] : p.tiles.map((_, i) => p.y - (p.tiles.length - 1 - i));
    for (const y of cells) blocked.add(`${p.x},${y}`);
  }
  for (const f of layout.fountains) {
    for (let y = f.tileY; y < f.tileY + f.heightTiles; y++) for (let x = f.tileX; x < f.tileX + f.widthTiles; x++) blocked.add(`${x},${y}`);
  }
  const onRoad = (x: number, y: number) => layout.roads.some((r) => inRect(x, y, r));
  const solids: Array<{ rect: TileRect; label: string }> = [
    ...layout.buildings.map((b) => ({ rect: b as TileRect, label: `building ${b.companyId}` })),
    ...layout.fillers.map((f) => ({ rect: f as TileRect, label: `filler ${f.kind}@${f.tileX},${f.tileY}` })),
  ];
  const owner = new Map<string, string>();
  for (const { rect, label } of solids) {
    for (let y = rect.tileY; y < rect.tileY + rect.heightTiles; y++) {
      for (let x = rect.tileX; x < rect.tileX + rect.widthTiles; x++) {
        const at = `${x},${y}`;
        if (layout.terrain[y]?.[x] !== '.') problems.push(`${label}: off land at ${at}`);
        else if (onRoad(x, y)) problems.push(`${label}: on road at ${at}`);
        const other = owner.get(at);
        if (other) problems.push(`${label}: overlaps ${other}`);
        owner.set(at, label);
      }
    }
  }
  for (const b of layout.buildings) {
    const door = doorTile(b);
    const fx = door.tileX;
    const fy = door.tileY + 1;
    const walkable = layout.terrain[fy]?.[fx] === '.' && !onRoad(fx, fy) && !owner.has(`${fx},${fy}`) && !blocked.has(`${fx},${fy}`);
    if (!walkable || !isSidewalk(map, fx, fy)) problems.push(`building ${b.companyId}: door front blocked`);
  }
  const stand = [Math.floor(layout.busStop.stand.x / TILE), Math.floor(layout.busStop.stand.y / TILE)] as const;
  if (blocked.has(`${stand[0]},${stand[1]}`) || owner.has(`${stand[0]},${stand[1]}`)) problems.push('bus stop: stand blocked');
  if (problems.length > 0) {
    throw new Error(`invalid layout: ${problems.slice(0, 12).join('; ')}${problems.length > 12 ? ` (+${problems.length - 12})` : ''}`);
  }
  return { cars: cars.length, slots: layout.parkingSlots.length, invalid: 0 };
}

/** 두 웨이포인트 사이(같은 행·열) 타일 */
export function tilesBetween(a: readonly [number, number], b: readonly [number, number]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const dx = Math.sign(b[0] - a[0]);
  const dy = Math.sign(b[1] - a[1]);
  let [x, y] = a;
  out.push([x, y]);
  while (x !== b[0] || y !== b[1]) {
    x += dx;
    y += dy;
    out.push([x, y]);
  }
  return out;
}

/**
 * NPC 다음 웨이포인트 (경로 위 이웃 중 무작위, 되돌아가기는 막다른 곳에서만). rand는 [0,1)
 */
export function nextWaypoint(
  route: Pick<NpcRoute, 'points' | 'closed'>,
  current: number,
  previous: number | null,
  rand: number,
): number {
  const n = route.points.length;
  const neighbors: number[] = [];
  if (current + 1 < n) neighbors.push(current + 1);
  else if (route.closed) neighbors.push(0);
  if (current - 1 >= 0) neighbors.push(current - 1);
  else if (route.closed) neighbors.push(n - 1);
  const forward = neighbors.filter((i) => i !== previous);
  const pool = forward.length > 0 ? forward : neighbors;
  return pool[Math.min(pool.length - 1, Math.floor(rand * pool.length))]!;
}
