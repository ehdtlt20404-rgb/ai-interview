import type { CompanyTier } from '../../api/types';
import { BUILDINGS, type BuildingConfig } from '../config/buildings';
import { MAP_TILES_H, MAP_TILES_W, ROADS, type TileRect } from '../config/world';
import { doorTile } from '../logic/geometry';
import {
  AWNING,
  BUSH,
  CAR,
  CROSSWALK,
  DOOR,
  DOOR_TILES,
  FENCE,
  FLOWERS,
  GRASS,
  LAMP,
  PLAZA,
  PROP,
  ROAD,
  ROOF_GREY,
  ROOF_TAN,
  SIDEWALK,
  SIGNPOST,
  TREE,
  WALL_ORANGE,
  WALL_ORANGE_PILLAR,
  WALL_RED,
  WALL_RED_PILLAR,
  WATER,
  WINDOW,
  type NineSlice,
  type WallStyle,
} from './urbanTiles';

/**
 * 마을 레이아웃 (Tiled 없이 코드로). 타일 좌표, 40×30.
 *
 *   열: 1~8 왼쪽 블록 | 9~10 세로 도로 | 11~28 가운데 블록 | 29~30 세로 도로 | 31~38 오른쪽 블록
 *   행: 1~11 위(LARGE·MID) | 12~13 가로 도로 | 14~20 가운데(STARTUP·SME·SI) | 21~22 가로 도로 | 23~28 아래(스폰 광장)
 *   가장자리 0·39열, 0·29행은 나무 울타리
 */

export type LayerName = 'ground' | 'deco' | 'objects' | 'detail' | 'above';
/** 아래 → 위 그리는 순서. ground·deco는 캐릭터 아래, objects는 충돌, detail은 창문·차양, above는 캐릭터를 가린다 */
export const LAYER_ORDER: readonly LayerName[] = ['ground', 'deco', 'objects', 'detail', 'above'];

export const EMPTY = -1;

export interface BuildingStyle {
  roof: NineSlice;
  /** 지붕 줄 수 (나머지는 외벽) */
  roofRows: number;
  wall: WallStyle;
  door: number;
  window: number;
  /** 맨 윗벽에 창문 대신 차양 */
  awning?: boolean;
}

export const BUILDING_STYLES: Record<CompanyTier, BuildingStyle> = {
  STARTUP: { roof: ROOF_TAN, roofRows: 2, wall: WALL_ORANGE, door: DOOR.wood, window: WINDOW.creamSquare, awning: true },
  SME: { roof: ROOF_GREY, roofRows: 2, wall: WALL_RED, door: DOOR.glass, window: WINDOW.creamSmall },
  SI: { roof: ROOF_GREY, roofRows: 2, wall: WALL_ORANGE_PILLAR, door: DOOR.glassWide, window: WINDOW.greySquare },
  MID: { roof: ROOF_TAN, roofRows: 3, wall: WALL_RED_PILLAR, door: DOOR.metalDouble, window: WINDOW.creamWide },
  LARGE: { roof: ROOF_GREY, roofRows: 3, wall: WALL_RED, door: DOOR.glassDouble, window: WINDOW.greyTall },
};

/** 소품 1개. tiles는 위 → 아래, 기준(x, y)은 맨 아래 칸 */
export interface Prop {
  name: string;
  x: number;
  y: number;
  tiles: readonly number[];
  /** tall: 위 칸은 above(가림), 맨 아래만 충돌 / solid: 전부 충돌 / flat: deco(밟고 지나감) */
  mode: 'tall' | 'solid' | 'flat';
}

const tall = (name: string, x: number, y: number, tiles: readonly number[]): Prop => ({ name, x, y, tiles, mode: 'tall' });
const solid = (name: string, x: number, y: number, tiles: readonly number[]): Prop => ({ name, x, y, tiles, mode: 'solid' });
const flat = (name: string, x: number, y: number, tile: number): Prop => ({ name, x, y, tiles: [tile], mode: 'flat' });
/** 차는 (x, y)가 위 칸, 아래로 2칸 */
const car = (x: number, y: number, tiles: readonly [number, number]): Prop => solid('car', x, y + 1, tiles);

export interface NpcRoute {
  /** 웨이포인트(타일). 이웃끼리는 같은 행 또는 같은 열 */
  points: ReadonlyArray<readonly [number, number]>;
  /** 마지막 → 처음도 이어지는지 */
  closed: boolean;
}

export interface TownLayout {
  width: number;
  height: number;
  roads: readonly TileRect[];
  parks: readonly TileRect[];
  plazas: readonly TileRect[];
  parkingLots: readonly TileRect[];
  fountain: TileRect;
  buildings: readonly BuildingConfig[];
  props: readonly Prop[];
  npcRoutes: readonly NpcRoute[];
  /** "취업 마을" 표지판 위치(타일) */
  townSign: { x: number; y: number; text: string };
}

const rect = (tileX: number, tileY: number, widthTiles: number, heightTiles: number): TileRect => ({
  tileX,
  tileY,
  widthTiles,
  heightTiles,
});

export const TOWN_LAYOUT: TownLayout = {
  width: MAP_TILES_W,
  height: MAP_TILES_H,
  roads: ROADS,
  parks: [
    rect(1, 1, 7, 3), // MID 뒤
    rect(12, 2, 3, 6), // LARGE 왼쪽
    rect(25, 2, 3, 6), // LARGE 오른쪽
    rect(32, 2, 6, 8), // 오른쪽 위 공원
    rect(18, 16, 4, 4), // SME·SI 사이
    rect(2, 24, 6, 5), // 왼쪽 아래 공원
    rect(32, 24, 6, 5), // 오른쪽 아래 공원
  ],
  plazas: [
    rect(13, 9, 14, 2), // LARGE 앞 광장
    rect(14, 24, 12, 5), // 스폰 광장
  ],
  parkingLots: [rect(32, 15, 6, 5)],
  fountain: rect(18, 25, 4, 2),
  buildings: BUILDINGS,
  props: [
    // ----- 위 블록 -----
    tall('tree', 2, 3, TREE.big),
    tall('tree', 4, 3, TREE.small),
    tall('tree', 6, 3, TREE.big),
    flat('flowers', 3, 2, FLOWERS[0]),
    flat('flowers', 5, 2, FLOWERS[2]),
    tall('tree', 12, 3, TREE.big),
    tall('tree', 14, 4, TREE.cypress),
    tall('tree', 13, 7, TREE.small),
    solid('bush', 12, 6, [BUSH.round]),
    tall('tree', 27, 3, TREE.big),
    tall('tree', 25, 4, TREE.cypress),
    tall('tree', 26, 7, TREE.small),
    solid('bush', 27, 6, [BUSH.round]),
    tall('lamp', 14, 10, LAMP.double),
    tall('lamp', 25, 10, LAMP.double),
    solid('bench', 17, 10, [PROP.benchWood]),
    solid('bench', 23, 10, [PROP.benchWood]),
    solid('hydrant', 15, 10, [PROP.hydrant]),
    tall('tree', 33, 4, TREE.orangeBig),
    tall('tree', 36, 4, TREE.orangeSmall),
    tall('tree', 34, 7, TREE.big),
    flat('flowers', 33, 6, FLOWERS[1]),
    flat('flowers', 36, 6, FLOWERS[3]),
    solid('bench', 35, 8, [PROP.benchSmall]),
    solid('bush', 32, 9, [BUSH.pine]),
    solid('bush', 37, 9, [BUSH.pine]),
    tall('lamp', 35, 10, LAMP.street),
    solid('trash', 7, 4, [PROP.trashGrey]),
    tall('lamp', 1, 10, LAMP.street),
    // ----- 가운데 블록 -----
    tall('tree', 2, 18, TREE.bigPot),
    tall('lamp', 7, 16, LAMP.lantern),
    solid('trash', 7, 19, [PROP.trashRed]),
    tall('lamp', 12, 17, LAMP.lantern),
    solid('trash', 12, 19, [PROP.bin]),
    tall('tree', 19, 17, TREE.small),
    tall('tree', 20, 19, TREE.big),
    flat('flowers', 18, 17, FLOWERS[0]),
    flat('flowers', 21, 17, FLOWERS[2]),
    solid('bench', 18, 19, [PROP.benchSmall]),
    solid('mailbox', 27, 19, [PROP.mailbox]),
    tall('lamp', 27, 16, LAMP.lantern),
    car(33, 15, CAR.orangeVan),
    car(35, 15, CAR.greenCar),
    car(37, 15, CAR.redCar),
    solid('cone', 32, 19, [PROP.cone]),
    solid('cone', 37, 19, [PROP.cone]),
    // ----- 도로 위 주차 -----
    car(9, 3, CAR.redVan),
    car(30, 6, CAR.greenTruck),
    car(10, 25, CAR.orangeCar),
    car(29, 17, CAR.redCar),
    // ----- 스폰 광장 -----
    solid('bench', 17, 24, [PROP.benchWood]),
    solid('bench', 22, 24, [PROP.benchWood]),
    solid('bench', 17, 27, [PROP.benchWood]),
    solid('bench', 22, 27, [PROP.benchWood]),
    tall('lamp', 15, 25, LAMP.green),
    tall('lamp', 24, 25, LAMP.green),
    tall('lamp', 15, 28, LAMP.green),
    tall('lamp', 24, 28, LAMP.green),
    tall('signpost', 19, 24, SIGNPOST),
    tall('tree', 12, 25, TREE.big),
    tall('tree', 13, 28, TREE.cypress),
    solid('trash', 26, 24, [PROP.trashGrey]),
    tall('tree', 27, 25, TREE.big),
    tall('tree', 26, 28, TREE.cypress),
    // ----- 아래 공원 -----
    tall('tree', 3, 25, TREE.big),
    tall('tree', 6, 25, TREE.orangeBig),
    solid('bush', 2, 27, [BUSH.round]),
    solid('bush', 7, 27, [BUSH.roundTree]),
    flat('flowers', 4, 27, FLOWERS[1]),
    flat('flowers', 5, 27, FLOWERS[3]),
    solid('bench', 4, 28, [PROP.benchSmall]),
    tall('tree', 33, 26, TREE.big),
    tall('tree', 36, 26, TREE.small),
    flat('flowers', 34, 27, FLOWERS[0]),
    flat('flowers', 35, 27, FLOWERS[2]),
    solid('bush', 32, 28, [BUSH.pine]),
    solid('bush', 37, 28, [BUSH.potted]),
    solid('trash', 34, 24, [PROP.bin]),
  ],
  npcRoutes: [
    // 가운데 블록 둘레
    { points: [[11, 14], [28, 14], [28, 20], [11, 20]], closed: true },
    // 왼쪽 가운데 블록 둘레
    { points: [[1, 14], [8, 14], [8, 20], [1, 20]], closed: true },
    // 오른쪽 가운데 블록 둘레 (주차장)
    { points: [[31, 14], [38, 14], [38, 20], [31, 20]], closed: true },
    // LARGE 앞 인도
    { points: [[11, 11], [20, 11], [28, 11]], closed: false },
    // 스폰 광장 위·옆 인도
    { points: [[11, 28], [11, 23], [20, 23], [28, 23], [28, 28]], closed: false },
  ],
  townSign: { x: 19, y: 23, text: '취업 마을' },
};

// ===== 합성 =====

export interface TownMap {
  width: number;
  height: number;
  layers: Record<LayerName, number[][]>;
  /** objects 레이어에서 충돌하는 타일 인덱스 (문 제외) */
  collideIndices: number[];
}

const grid = (w: number, h: number): number[][] => Array.from({ length: h }, () => new Array<number>(w).fill(EMPTY));

const inRect = (x: number, y: number, r: TileRect) =>
  x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;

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
function paintBuilding(layers: Record<LayerName, number[][]>, b: BuildingConfig, style: BuildingStyle): void {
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
        if (x === door.tileX && y === door.tileY) {
          tile = style.door;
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

/** 레이아웃 → 레이어 5장 (순수 함수, Phaser 없음) */
export function composeTown(layout: TownLayout = TOWN_LAYOUT): TownMap {
  const { width: W, height: H } = layout;
  const layers: Record<LayerName, number[][]> = {
    ground: grid(W, H),
    deco: grid(W, H),
    objects: grid(W, H),
    detail: grid(W, H),
    above: grid(W, H),
  };
  const isRoad = (x: number, y: number) => layout.roads.some((r) => inRect(x, y, r));
  const isIntersection = (x: number, y: number) => layout.roads.filter((r) => inRect(x, y, r)).length > 1;

  // 바닥: 인도(경계석 자동) + 도로(차선)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!isRoad(x, y)) {
        layers.ground[y]![x] = sidewalkTile(isRoad, x, y);
        continue;
      }
      let tile: number = ROAD.plain;
      if (!isIntersection(x, y)) {
        const road = layout.roads.find((r) => inRect(x, y, r))!;
        const horizontal = road.widthTiles > road.heightTiles;
        if (horizontal && x % 2 === 0) {
          // 가운데 점선 = 위 차선 아래 선 + 아래 차선 위 선
          tile = y === road.tileY ? ROAD.lineBottom : ROAD.lineTop;
        } else if (!horizontal && y % 2 === 0) {
          tile = x === road.tileX ? ROAD.lineRight : ROAD.lineLeft;
        }
      }
      layers.ground[y]![x] = tile;
    }
  }

  // 횡단보도: 교차로에 붙은 도로 칸
  for (const v of layout.roads.filter((r) => r.heightTiles > r.widthTiles)) {
    for (const h of layout.roads.filter((r) => r.widthTiles > r.heightTiles)) {
      // 세로 도로 위·아래
      for (const y of [h.tileY - 1, h.tileY + h.heightTiles]) {
        for (let x = v.tileX; x < v.tileX + v.widthTiles; x++) {
          if (isRoad(x, y) && !isIntersection(x, y)) {
            const i = x - v.tileX;
            const cw = CROSSWALK.onVerticalRoad;
            layers.deco[y]![x] = i === 0 ? cw.left : i === v.widthTiles - 1 ? cw.right : cw.middle;
          }
        }
      }
      // 가로 도로 왼·오른쪽
      for (const x of [v.tileX - 1, v.tileX + v.widthTiles]) {
        for (let y = h.tileY; y < h.tileY + h.heightTiles; y++) {
          if (isRoad(x, y) && !isIntersection(x, y)) {
            const i = y - h.tileY;
            const cw = CROSSWALK.onHorizontalRoad;
            layers.deco[y]![x] = i === 0 ? cw.top : i === h.heightTiles - 1 ? cw.bottom : cw.middle;
          }
        }
      }
    }
  }

  for (const r of layout.parks) paintNineSlice(layers.ground, r, GRASS);
  for (const r of layout.plazas) paintNineSlice(layers.ground, r, PLAZA);
  for (const r of layout.parkingLots) {
    for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) {
      for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) {
        layers.ground[y]![x] = ROAD.plain;
      }
    }
    layers.ground[r.tileY + r.heightTiles - 1]![r.tileX + 1] = ROAD.parking;
  }
  paintNineSlice(layers.objects, layout.fountain, WATER);

  for (const b of layout.buildings) paintBuilding(layers, b, BUILDING_STYLES[b.tier]);

  for (const p of layout.props) {
    const n = p.tiles.length;
    p.tiles.forEach((tile, i) => {
      const y = p.y - (n - 1 - i);
      const layer: LayerName = p.mode === 'flat' ? 'deco' : p.mode === 'tall' && i < n - 1 ? 'above' : 'objects';
      layers[layer][y]![p.x] = tile;
    });
  }

  // 울타리
  for (let x = 0; x < W; x++) {
    const tile = x === 0 ? FENCE.left : x === W - 1 ? FENCE.right : FENCE.middle;
    layers.objects[0]![x] = tile;
    layers.objects[H - 1]![x] = tile;
  }
  for (let y = 1; y < H - 1; y++) {
    layers.objects[y]![0] = FENCE.vertical;
    layers.objects[y]![W - 1] = FENCE.vertical;
  }

  const collide = new Set<number>();
  for (const row of layers.objects) {
    for (const t of row) {
      if (t !== EMPTY && !DOOR_TILES.includes(t)) collide.add(t);
    }
  }
  return { width: W, height: H, layers, collideIndices: [...collide].sort((a, b) => a - b) };
}

/** 걸을 수 있는 칸: objects가 비었거나 문 */
export function isWalkable(map: TownMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  const t = map.layers.objects[y]![x]!;
  return t === EMPTY || DOOR_TILES.includes(t);
}

/** 인도 바닥(경계석 포함)인지 */
export function isSidewalk(map: TownMap, x: number, y: number): boolean {
  const t = map.layers.ground[y]?.[x];
  return t !== undefined && SIDEWALK.some((row) => row.includes(t));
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
export function nextWaypoint(route: NpcRoute, current: number, previous: number | null, rand: number): number {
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
