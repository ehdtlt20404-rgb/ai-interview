import { COMPANY_TIERS, type CompanyTier } from '../../api/types';
import { BUILDING_SIZE, type BuildingConfig } from '../config/buildings';
import { TILE, type TileRect } from '../config/world';
import { doorTile } from '../logic/geometry';
import { districtTitle, type District, type DistrictKey, type DistrictTheme, type Side } from './districts';
import {
  AWNING,
  BARRIER,
  BUSH,
  CAR,
  CROSSWALK,
  DOOR,
  DOOR_MAT,
  FENCE,
  FLOWERS,
  GRASS,
  GREY_FLOOR,
  LAMP,
  MESH_FENCE,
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
  WIRE,
  type NineSlice,
  type WallStyle,
} from './urbanTiles';

/**
 * 마을 레이아웃 (Tiled 없이 코드로). 지역 마을은 regionLayout.ts의 buildRegionLayout이 구역마다 buildDistrict()를
 * 한 번씩 불러 만든다 (좌표를 하나하나 찍지 않는다). 구역 크기는 district.rect를 따른다 (지금은 28×22).
 *
 *   구역 안 (지역 좌표, 28×22 기준): 0·27열, 0·21행 = 둘레 인도(NPC 길) / 1·26열, 1·20행 = 울타리(출입구만 뚫림)
 *                                   2~25열 × 2~19행 = 지구 바닥(테마), 건물·소품
 *   회사 블록: 건물 2~3채를 한 줄로(문이 같은 줄), 정문은 가운데 광장 쪽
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
  door: number;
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

/** 규모별 기본 모양에 지구 테마를 입힌다 */
export function styleFor(theme: DistrictTheme, tier: CompanyTier): BuildingStyle {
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

/** 배치된 건물: 위치·회사 id + 지구·모양 */
export interface PlacedBuilding extends BuildingConfig {
  district: DistrictKey;
  style: BuildingStyle;
}

// ===== 소품 =====

/**
 * 배치 물체 종류. 충돌 박스는 타일 인덱스가 아니라 이 종류로 정한다 (collision.ts의 collisionBoxFor)
 * - building: 외곽 전체 / tree: 밑동 1×1 / fence: 울타리·생울타리·벽·분수 테두리, 타일 전체
 * - lamp·sign: 기둥 바닥 0.5×0.5 / bench·planter·trash·mailbox: 1×1 / car: 차체 전체 / decor: 충돌 없음
 */
export type ObjectKind =
  | 'building'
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
  gate: 'lamp',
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
const tall = (name: PropName, x: number, y: number, tiles: readonly number[]): Prop => prop(name, x, y, tiles, 'tall');
const solid = (name: PropName, x: number, y: number, tiles: readonly number[]): Prop => prop(name, x, y, tiles, 'solid');
const pot = (x: number, y: number, tile: number): Prop => prop('flowers', x, y, [tile], 'solid');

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

/** 지도 위 글자 (지구 입구 간판, 광장 표지판·이정표). x·y는 타일 좌표, 글자 아래 가운데 기준 */
export interface MapLabel {
  x: number;
  y: number;
  text: string;
  kind: 'district' | 'town' | 'direction' | 'bus';
}

/** 차를 세울 수 있는 칸 (1×2 세로 차의 아래 칸). curb: 세로 대로 가장자리 주차 차선 / lot: 공장 지구 주차장(P) */
export interface ParkingSlot {
  x: number;
  y: number;
  kind: 'curb' | 'lot';
}

/** 지구 경계 출입구 */
export interface DistrictGate {
  district: DistrictKey;
  side: Side;
  /** 광장을 향한 정문 (아치·간판) */
  main: boolean;
  /** 경계에서 뚫린 칸 (월드 타일) */
  cells: ReadonlyArray<readonly [number, number]>;
  /** 밝은 보도블록을 까는 칸: 개구부 + 안쪽 1줄 */
  floorCells: ReadonlyArray<readonly [number, number]>;
  floorTile: number;
}

/** 버스 정류장 (광장, E → 지역 선택). tile = 표지판 기둥 칸, stand = 진입 판정 중심(px, 표지판 앞) */
export interface BusStop {
  tile: readonly [number, number];
  stand: { x: number; y: number };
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
  roads: readonly TileRect[];
  gates: readonly DistrictGate[];
  parkingSlots: readonly ParkingSlot[];
  districts: readonly District[];
  floors: readonly Floor[];
  fountains: readonly TileRect[];
  buildings: readonly PlacedBuilding[];
  props: readonly Prop[];
  /** above 레이어 전깃줄 (입구 아치) */
  wires: ReadonlyArray<readonly [number, number]>;
  npcRoutes: readonly NpcRoute[];
  labels: readonly MapLabel[];
}

/** 지구에 들어갈 회사 (위치는 buildDistrict가 정한다) */
export interface DistrictCompany {
  companyId: string;
  tier: CompanyTier;
}

// ----- 구역 안 지역 좌표 (구역 크기 w×h) -----

interface Inner {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** 경계 울타리 줄 (지역 좌표, 둘레 인도 바로 안쪽) */
const ringOf = (w: number, h: number): TileRect => ({ tileX: 1, tileY: 1, widthTiles: w - 2, heightTiles: h - 2 });
/** 지구 바닥 (울타리 안쪽) */
const innerOf = (w: number, h: number): Inner => ({ x0: 2, y0: 2, x1: w - 3, y1: h - 3 });
const GATE_WIDTH = 4;
/** 회사 블록 건물 줄: 문 앞 칸(아래 줄) 위치 — 정문이 위면 아래쪽 줄, 나머지는 위쪽 줄 */
const FRONT_ROW_TOP_ENTRANCE = 2; // inner.y1 - 2
const FRONT_ROW_DEFAULT = 12;
/** 옆(왼·오른) 출입구는 건물 줄 아래 마당 높이에 낸다 (울타리 변의 몇 번째 칸부터) */
const SIDE_GATE_START = 13;
const LATTICE = 3;

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
/** 경계 변에서 지구 안쪽 방향 */
const INWARD: Record<Side, readonly [number, number]> = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] };

const inRect = (x: number, y: number, r: TileRect) =>
  x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;

// ----- 경계 (울타리 + 출입구) -----

/** 울타리 타일 한 벌: 가로(왼 끝·가운데·오른 끝), 세로 */
export interface FenceTiles {
  left: number;
  middle: number;
  right: number;
  vertical: number;
}

/** 출입구 최소 폭 (발 박스가 여유 있게 지나가는 3칸) */
export const MIN_GATE_WIDTH = 3;

/** 경계 개구부. start = 그 변의 몇 번째 칸부터(0 = 모서리), 양옆에 기둥이 들어갈 자리가 있어야 한다 */
export interface BoundaryGate {
  side: Side;
  start: number;
  width: number;
  /** arch: 가로등 아치(위·아래 변, 전깃줄과 이어짐) / post: 돌기둥 */
  pillar: 'arch' | 'post';
}

export interface Boundary {
  props: Prop[];
  openings: Array<{ side: Side; cells: Array<[number, number]> }>;
}

/** 변의 칸 (월드 타일, 변을 따라 순서대로, 모서리 포함) */
function sideCells(rect: TileRect, side: Side): Array<[number, number]> {
  const { tileX: x0, tileY: y0, widthTiles: w, heightTiles: h } = rect;
  if (side === 'top' || side === 'bottom') {
    const y = side === 'top' ? y0 : y0 + h - 1;
    return Array.from({ length: w }, (_, i) => [x0 + i, y]);
  }
  const x = side === 'left' ? x0 : x0 + w - 1;
  return Array.from({ length: h }, (_, i) => [x, y0 + i]);
}

/**
 * 사각형 둘레를 울타리로 두르고, gates 자리만 명시적으로 뚫는다 (양옆 기둥).
 * 나무·덤불은 경계로 쓰지 않는다 — 막히는 경계는 항상 울타리로 보인다.
 */
export function buildBoundary(rect: TileRect, gates: readonly BoundaryGate[], tiles: FenceTiles): Boundary {
  const key = (x: number, y: number) => `${x},${y}`;
  const open = new Set<string>();
  const pillars = new Map<string, BoundaryGate['pillar']>();
  const openings: Boundary['openings'] = [];
  for (const g of gates) {
    const cells = sideCells(rect, g.side);
    if (g.width < MIN_GATE_WIDTH) {
      throw new Error(`gate too narrow: ${g.side} width=${g.width}`);
    }
    if (g.start < 2 || g.start + g.width > cells.length - 2) {
      throw new Error(`gate has no room for pillars: ${g.side} start=${g.start} width=${g.width}`);
    }
    const gateCells = cells.slice(g.start, g.start + g.width);
    for (const [x, y] of gateCells) open.add(key(x, y));
    for (const [x, y] of [cells[g.start - 1]!, cells[g.start + g.width]!]) pillars.set(key(x, y), g.pillar);
    openings.push({ side: g.side, cells: gateCells });
  }
  const top = rect.tileY;
  const bottom = rect.tileY + rect.heightTiles - 1;
  const left = rect.tileX;
  const right = rect.tileX + rect.widthTiles - 1;
  const onRing = (x: number, y: number) =>
    x >= left && x <= right && y >= top && y <= bottom && (x === left || x === right || y === top || y === bottom);
  const isFence = (x: number, y: number) => onRing(x, y) && !open.has(key(x, y)) && !pillars.has(key(x, y));

  const props: Prop[] = [];
  const ring = new Map<string, [number, number]>();
  for (const side of ['top', 'bottom', 'left', 'right'] as const) {
    for (const c of sideCells(rect, side)) ring.set(key(c[0], c[1]), c);
  }
  for (const [x, y] of ring.values()) {
    const k = key(x, y);
    if (open.has(k)) continue;
    const pillar = pillars.get(k);
    if (pillar) {
      props.push(pillar === 'arch' ? tall('gate', x, y, LAMP.double) : solid('pillar', x, y, [PROP.stoneBlock]));
      continue;
    }
    let tile: number = tiles.vertical;
    if (y === top || y === bottom) {
      const l = isFence(x - 1, y);
      const r = isFence(x + 1, y);
      tile = !l && r ? tiles.left : l && !r ? tiles.right : tiles.middle;
    }
    props.push(solid('fence', x, y, [tile]));
  }
  return { props, openings };
}

/** 규모 순서 (작은 회사부터) */
const TIER_RANK = Object.fromEntries(COMPANY_TIERS.map((t, i) => [t, i])) as Record<CompanyTier, number>;

/** 회사 블록 건물이 한 줄에 들어가는지 (구역 폭 w): 바닥 테두리 길 2열과 울타리·인도를 빼고, 건물 사이 1칸 이상 */
export function blockRowFits(tiers: readonly CompanyTier[], w: number): boolean {
  const usable = w - 6;
  const sum = tiers.reduce((acc, t) => acc + BUILDING_SIZE[t].w, 0);
  return sum + Math.max(0, tiers.length - 1) <= usable;
}

/**
 * 회사 블록 건물 자리 (지역 좌표, 왼쪽 위): 2~3채를 한 줄로, 문(맨 아래 줄)이 같은 높이.
 * 정문이 위면 줄을 아래쪽에, 아니면 위쪽에 두고 반대편은 마당(소품·주차장). 작은 회사가 왼쪽(정문이 오른쪽이면 오른쪽).
 * 반환 순서는 companies 순서와 같다
 */
function blockSlots(companies: readonly DistrictCompany[], entrance: Side, w: number, h: number): Array<[number, number]> {
  const inner = innerOf(w, h);
  const order = companies
    .map((c, i) => ({ c, i }))
    .sort((p, q) => TIER_RANK[p.c.tier] - TIER_RANK[q.c.tier] || p.i - q.i);
  if (entrance === 'right') order.reverse();
  const widths = order.map(({ c }) => BUILDING_SIZE[c.tier].w);
  const usable = w - 6;
  const free = usable - widths.reduce((acc, x) => acc + x, 0);
  if (free < order.length - 1) {
    throw new Error('block row does not fit: ' + companies.map((c) => c.tier).join(','));
  }
  const gap = order.length > 1 ? Math.max(1, Math.floor(free / (order.length + 1))) : 0;
  const outer = Math.floor((free - gap * (order.length - 1)) / 2);
  const front = entrance === 'top' ? inner.y1 - FRONT_ROW_TOP_ENTRANCE : FRONT_ROW_DEFAULT;
  const slots: Array<[number, number]> = new Array<[number, number]>(companies.length);
  let x = inner.x0 + 1 + outer;
  order.forEach(({ c, i }, k) => {
    slots[i] = [x, front - BUILDING_SIZE[c.tier].h];
    x += widths[k]! + gap;
  });
  return slots;
}

const FLOOR_OF: Record<DistrictTheme, FloorKind | null> = {
  modern: 'grey',
  cafe: 'plaza',
  garden: 'grass',
  factory: 'asphalt',
  classic: null,
  plaza: 'plaza',
  park: 'grass',
};

/** 테마별 소품 후보 (격자 칸마다 하나씩 돌아가며) */
const THEME_PROPS: Record<DistrictTheme, ReadonlyArray<(x: number, y: number) => Prop>> = {
  modern: [
    (x, y) => tall('lamp', x, y, LAMP.street),
    (x, y) => solid('bollard', x, y, [PROP.bollard]),
    (x, y) => tall('lamp', x, y, LAMP.double),
    (x, y) => solid('plant', x, y, [BUSH.potted]),
    (x, y) => tall('lamp', x, y, LAMP.street),
    (x, y) => solid('bench', x, y, [PROP.benchSmall]),
  ],
  cafe: [
    (x, y) => solid('bench', x, y, [PROP.benchWood]),
    (x, y) => solid('plant', x, y, [BUSH.potted]),
    (x, y) => pot(x, y, FLOWERS[0]),
    (x, y) => tall('lamp', x, y, LAMP.lantern),
    (x, y) => solid('bench', x, y, [PROP.benchSmall]),
    (x, y) => tall('tree', x, y, TREE.small),
  ],
  garden: [
    (x, y) => tall('tree', x, y, TREE.orangeBig),
    (x, y) => pot(x, y, FLOWERS[1]),
    (x, y) => solid('bush', x, y, [BUSH.orangeSmall]),
    (x, y) => pot(x, y, FLOWERS[3]),
    (x, y) => tall('tree', x, y, TREE.orangeSmall),
    (x, y) => tall('lamp', x, y, LAMP.green),
    (x, y) => pot(x, y, FLOWERS[2]),
  ],
  factory: [
    (x, y) => solid('cone', x, y, [PROP.cone]),
    (x, y) => solid('barrier', x, y, [BARRIER.orangeWide]),
    (x, y) => solid('barrier', x, y, [BARRIER.orange]),
    (x, y) => tall('lamp', x, y, LAMP.street),
    (x, y) => solid('block', x, y, [PROP.stoneBlock]),
    (x, y) => solid('cone', x, y, [PROP.cone]),
    (x, y) => solid('barrier', x, y, [BARRIER.red]),
  ],
  classic: [
    (x, y) => tall('tree', x, y, TREE.big),
    (x, y) => tall('lamp', x, y, LAMP.street),
    (x, y) => solid('bench', x, y, [PROP.benchWood]),
    (x, y) => solid('bush', x, y, [BUSH.round]),
    (x, y) => tall('tree', x, y, TREE.cypress),
    (x, y) => solid('trash', x, y, [PROP.trashRed]),
  ],
  plaza: [
    (x, y) => tall('tree', x, y, TREE.big),
    (x, y) => pot(x, y, FLOWERS[0]),
    (x, y) => solid('bush', x, y, [BUSH.round]),
    (x, y) => tall('tree', x, y, TREE.cypress),
    (x, y) => pot(x, y, FLOWERS[3]),
  ],
  park: [
    (x, y) => tall('tree', x, y, TREE.big),
    (x, y) => pot(x, y, FLOWERS[1]),
    (x, y) => tall('tree', x, y, TREE.cypress),
    (x, y) => solid('bush', x, y, [BUSH.round]),
    (x, y) => tall('lamp', x, y, LAMP.green),
    (x, y) => tall('tree', x, y, TREE.small),
  ],
};

/** 격자 사이 꽃 화분 (1×1, 막힘). 공장·모던 지구는 비워 둔다 */
const FLAT_DECOR: Record<DistrictTheme, readonly number[]> = {
  modern: [],
  factory: [],
  cafe: [FLOWERS[0], FLOWERS[2]],
  garden: [FLOWERS[1], FLOWERS[3], FLOWERS[2]],
  classic: [FLOWERS[3]],
  plaza: [FLOWERS[1], FLOWERS[3]],
  park: [FLOWERS[0], FLOWERS[2]],
};

/** 경계 울타리 (테마별): 모던·공장은 철망, 나머지는 나무 울타리 */
const BOUNDARY_FENCE: Record<DistrictTheme, FenceTiles> = {
  modern: MESH_FENCE,
  factory: MESH_FENCE,
  cafe: FENCE,
  garden: FENCE,
  classic: FENCE,
  plaza: FENCE,
  park: FENCE,
};

/** 출입구 바닥: 지구 바닥과 대비되는 밝은 보도블록 (베이지 바닥 지구는 회색 타일) */
const GATE_FLOOR: Record<DistrictTheme, number> = {
  modern: PLAZA[1][1],
  factory: PLAZA[1][1],
  garden: PLAZA[1][1],
  classic: PLAZA[1][1],
  cafe: GREY_FLOOR[1][1],
  plaza: GREY_FLOOR[1][1],
  park: GREY_FLOOR[1][1],
};

/** 지역 좌표 사각형 안인가 */
const inLocal = (x: number, y: number, r: readonly [number, number, number, number]) =>
  x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3];

export interface DistrictParts {
  gates: DistrictGate[];
  parkingSlots: ParkingSlot[];
  floors: Floor[];
  fountains: TileRect[];
  buildings: PlacedBuilding[];
  props: Prop[];
  wires: Array<[number, number]>;
  routes: NpcRoute[];
  labels: MapLabel[];
  /** 광장만: 기본 스폰(px)과 버스 정류장 */
  spawn?: { x: number; y: number };
  busStop?: BusStop;
}

const ARROWS: Record<string, string> = {
  '0,-1': '↑',
  '-1,0': '←',
  '1,0': '→',
  '0,1': '↓',
};

/** 광장 이정표 글자: 화살표 + 지구 이름 (오른쪽이면 이름 뒤에 화살표) */
function directionText(from: District, target: District): string {
  const arrow = ARROWS[`${Math.sign(target.col - from.col)},${Math.sign(target.row - from.row)}`] ?? '';
  return arrow === '→' ? `${target.label} ${arrow}` : `${arrow} ${target.label}`;
}

/** 광장 분수 크기·위치 (지역 좌표) */
const FOUNTAIN = { w: 6, h: 4, y: 6 } as const;
/** 버스 정류장 표지판 자리 (광장 지역 좌표) */
const BUS_STOP_AT = { x: 5, y: 15 } as const;

export interface DistrictContext {
  /** 같은 마을의 지구 전체 (광장 이정표용) */
  districts: readonly District[];
  /** 광장 표지판 글자 (지역 이름) */
  townName: string;
}

/**
 * 구역 1칸을 만든다. origin·크기·theme은 district에서, 회사는 companies 순서대로 자리에 넣는다.
 * 회사 블록: 2~3채 한 줄 + 울타리·정문(광장 쪽)·뒷문, 광장: 분수·버스 정류장·이정표, 공원: 호수·벤치
 */
export function buildDistrict(district: District, companies: readonly DistrictCompany[], context: DistrictContext): DistrictParts {
  const ox = district.rect.tileX;
  const oy = district.rect.tileY;
  const W = district.rect.widthTiles;
  const H = district.rect.heightTiles;
  const RING = ringOf(W, H);
  const INNER = innerOf(W, H);
  const theme = district.theme;
  const parts: DistrictParts = {
    gates: [],
    parkingSlots: [],
    floors: [],
    fountains: [],
    buildings: [],
    props: [],
    wires: [],
    routes: [],
    labels: [],
  };
  const key = (x: number, y: number) => `${x},${y}`;
  /** 소품을 두면 안 되는 칸 (지역 좌표): 건물 + 둘레 1칸, 입구 앞, 광장 분수·스폰 */
  const reserved = new Set<string>();
  const reserve = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) reserved.add(key(x, y));
  };
  // 지구 바닥 테두리 줄은 늘 걸을 수 있게 둔다
  const innerW = INNER.x1 - INNER.x0 + 1;
  const innerH = INNER.y1 - INNER.y0 + 1;
  reserve(INNER.x0, INNER.y0, innerW, 1);
  reserve(INNER.x0, INNER.y1, innerW, 1);
  reserve(INNER.x0, INNER.y0, 1, innerH);
  reserve(INNER.x1, INNER.y0, 1, innerH);

  // 둘레 인도: NPC 길 (닫힌 사각형)
  parts.routes.push({
    points: [
      [ox, oy],
      [ox + W - 1, oy],
      [ox + W - 1, oy + H - 1],
      [ox, oy + H - 1],
    ],
    closed: true,
    walkers: 2,
  });

  // 건물 자리 (경계 출입구가 건물 벽에 막히지 않게 먼저 정한다)
  const entrance = district.entrance;
  const slots: Array<[number, number]> =
    entrance === null || companies.length === 0 ? [] : blockSlots(companies, entrance, W, H);
  const buildingRects = companies.flatMap((c, i) => {
    const slot = slots[i];
    if (!slot) return [];
    const size = BUILDING_SIZE[c.tier];
    return [[slot[0], slot[1], size.w, size.h] as const];
  });

  const floor = FLOOR_OF[theme];
  if (entrance === null) {
    // 광장·공원: 울타리 없이 사방이 열려 있다
    if (floor) {
      parts.floors.push({ rect: { tileX: ox + 1, tileY: oy + 1, widthTiles: W - 2, heightTiles: H - 2 }, kind: floor });
    }
  } else {
    if (floor) {
      parts.floors.push({
        rect: { tileX: ox + INNER.x0, tileY: oy + INNER.y0, widthTiles: innerW, heightTiles: innerH },
        kind: floor,
      });
    }
    // 경계 울타리 + 정문(광장 쪽, 아치·전깃줄·간판) + 뒷문. 개구부는 모두 4칸 폭, 양옆 기둥
    const vertical = entrance === 'top' || entrance === 'bottom';
    const back = OPPOSITE[entrance];
    const mainStart = vertical ? (RING.widthTiles - GATE_WIDTH) / 2 : SIDE_GATE_START;
    const gates: BoundaryGate[] = [
      { side: entrance, start: mainStart, width: GATE_WIDTH, pillar: vertical ? 'arch' : 'post' },
      {
        side: back,
        start: vertical ? backGateStart(RING, back, buildingRects) : SIDE_GATE_START,
        width: GATE_WIDTH,
        pillar: 'post',
      },
    ];
    const ringWorld = { ...RING, tileX: ox + RING.tileX, tileY: oy + RING.tileY };
    const boundary = buildBoundary(ringWorld, gates, BOUNDARY_FENCE[theme]);
    parts.props.push(...boundary.props);
    for (const opening of boundary.openings) {
      const [dx, dy] = INWARD[opening.side];
      // 출입구 안쪽 2칸은 비워 둔다
      for (const [x, y] of opening.cells) {
        reserved.add(key(x - ox + dx, y - oy + dy));
        reserved.add(key(x - ox + 2 * dx, y - oy + 2 * dy));
      }
      parts.gates.push({
        district: district.key,
        side: opening.side,
        main: opening.side === entrance,
        cells: opening.cells,
        floorCells: [...opening.cells, ...opening.cells.map(([x, y]) => [x + dx, y + dy] as const)],
        floorTile: GATE_FLOOR[theme],
      });
    }
    const mainCells = boundary.openings.find((o) => o.side === entrance)!.cells.map(([x, y]) => [x - ox, y - oy] as const);
    const [gx0, gy0] = mainCells[0]!;
    if (vertical) {
      for (const [x, y] of mainCells) parts.wires.push([ox + x, oy + y - 1]);
      parts.labels.push({ x: ox + W / 2, y: oy + gy0 - 1, text: districtTitle(district), kind: 'district' });
    } else {
      parts.labels.push({ x: ox + gx0 + 0.5, y: oy + gy0 - 2, text: districtTitle(district), kind: 'district' });
    }
  }

  // 건물
  companies.forEach((c, i) => {
    const slot = slots[i];
    if (!slot) return;
    const size = BUILDING_SIZE[c.tier];
    parts.buildings.push({
      companyId: c.companyId,
      tier: c.tier,
      tileX: ox + slot[0],
      tileY: oy + slot[1],
      widthTiles: size.w,
      heightTiles: size.h,
      district: district.key,
      style: styleFor(theme, c.tier),
    });
    reserve(slot[0] - 1, slot[1] - 1, size.w + 2, size.h + 2);
    // 문 앞 두 칸까지 비워 둔다
    reserve(slot[0] + Math.floor(size.w / 2), slot[1] + size.h, 1, 3);
  });

  // 광장: 분수, 벤치·가로등, 지역 표지판, 버스 정류장, 이정표
  if (district.kind === 'plaza') {
    const { w: fw, h: fh, y: fy } = FOUNTAIN;
    const fx = W / 2 - fw / 2;
    parts.fountains.push({ tileX: ox + fx, tileY: oy + fy, widthTiles: fw, heightTiles: fh });
    reserve(fx - 2, fy - 2, fw + 4, fh + 4);
    for (const [x, y] of [
      [fx - 2, fy],
      [fx + fw + 1, fy],
      [fx - 2, fy + fh - 1],
      [fx + fw + 1, fy + fh - 1],
    ] as const) {
      parts.props.push(solid('bench', ox + x, oy + y, [PROP.benchWood]));
    }
    for (const [x, y] of [
      [fx - 1, fy - 1],
      [fx + fw, fy - 1],
      [fx - 1, fy + fh],
      [fx + fw, fy + fh],
    ] as const) {
      parts.props.push(tall('lamp', ox + x, oy + y, LAMP.green));
    }
    // 스폰 자리와 가운데 길은 비워 둔다
    reserve(W / 2 - 2, fy + fh, 4, H - fy - fh);
    reserve(1, H / 2 - 1, W - 2, 2);
    const signX = W / 2 + 2;
    const signY = fy + fh + 2;
    parts.props.push(tall('signpost', ox + signX, oy + signY, SIGNPOST));
    reserve(signX - 1, signY - 2, 3, 4);
    parts.labels.push({ x: ox + signX + 0.5, y: oy + signY - 1, text: context.townName, kind: 'town' });
    parts.spawn = { x: (ox + W / 2) * TILE, y: (oy + fy + fh + 4 + 0.5) * TILE };

    // 버스 정류장: 표지판 + 옆 벤치, 표지판 앞 칸에서 E (지역 선택)
    const bus = BUS_STOP_AT;
    parts.props.push(tall('busstop', ox + bus.x, oy + bus.y, SIGNPOST));
    parts.props.push(solid('bench', ox + bus.x + 1, oy + bus.y, [PROP.benchWood]));
    reserve(bus.x - 1, bus.y - 2, 4, 5);
    parts.labels.push({ x: ox + bus.x + 1, y: oy + bus.y - 1, text: '버스 정류장', kind: 'bus' });
    parts.busStop = {
      tile: [ox + bus.x, oy + bus.y],
      stand: { x: (ox + bus.x + 0.5) * TILE, y: (oy + bus.y + 1.5) * TILE },
    };

    // 이정표: 위·아래·왼쪽·오른쪽 바로 옆 지구
    const neighbor = (dc: number, dr: number) =>
      context.districts.find((d) => d.col === district.col + dc && d.row === district.row + dr);
    const posts: Array<{ x: number; y: number; target: District | undefined }> = [
      { x: W / 2 + 5, y: 3, target: neighbor(0, -1) },
      { x: W / 2 + 5, y: H - 2, target: neighbor(0, 1) },
      { x: 3, y: H / 2 - 2, target: neighbor(-1, 0) },
      { x: W - 4, y: H / 2 - 2, target: neighbor(1, 0) },
    ];
    for (const p of posts) {
      if (!p.target) continue;
      parts.props.push(tall('signpost', ox + p.x, oy + p.y, SIGNPOST));
      reserve(p.x - 1, p.y - 2, 3, 4);
      parts.labels.push({ x: ox + p.x + 0.5, y: oy + p.y - 1, text: directionText(district, p.target), kind: 'direction' });
    }
  }

  // 공원: 가운데 호수 + 둘레 벤치, 위에 이름
  if (district.kind === 'park') {
    const lw = 12;
    const lh = 7;
    const lx = Math.floor((W - lw) / 2);
    const ly = Math.floor((H - lh) / 2);
    parts.fountains.push({ tileX: ox + lx, tileY: oy + ly, widthTiles: lw, heightTiles: lh });
    reserve(lx - 2, ly - 2, lw + 4, lh + 4);
    for (const [x, y] of [
      [lx + 2, ly - 2],
      [lx + lw - 3, ly - 2],
      [lx + 2, ly + lh + 1],
      [lx + lw - 3, ly + lh + 1],
      [lx - 2, ly + Math.floor(lh / 2)],
      [lx + lw + 1, ly + Math.floor(lh / 2)],
    ] as const) {
      parts.props.push(solid('bench', ox + x, oy + y, [PROP.benchWood]));
    }
    parts.labels.push({ x: ox + W / 2, y: oy + ly - 2, text: district.label, kind: 'town' });
    // 가운데 십자 길은 비워 둔다
    reserve(W / 2 - 1, 1, 2, H - 2);
    reserve(1, H / 2 - 1, W - 2, 2);
  }

  // 공장 지구 주차장: 마당 쪽 테두리 길 바로 옆 줄에 P 칸 (차는 한 칸 건너 하나씩, 칸 사이는 지나갈 수 있다)
  if (theme === 'factory' && entrance !== null) {
    const y = entrance === 'top' ? INNER.y0 + 2 : INNER.y1 - 1;
    for (let x = INNER.x0 + 1; x <= INNER.x1 - 1; x += 2) {
      if (reserved.has(key(x, y)) || reserved.has(key(x, y - 1))) continue;
      parts.parkingSlots.push({ x: ox + x, y: oy + y, kind: 'lot' });
      reserve(x, y - 1, 2, 2);
    }
  }

  // 테마 소품: 격자 칸마다 (소품끼리 붙지 않아 길을 막지 않는다)
  const choices = THEME_PROPS[theme];
  const occupied = new Set<string>();
  let n = district.col * 3 + district.row;
  for (let y = INNER.y0 + 2; y <= INNER.y1 - 1; y += LATTICE) {
    for (let x = INNER.x0 + 1; x <= INNER.x1 - 1; x += LATTICE) {
      const prop = choices[n % choices.length]!(ox + x, oy + y);
      n++;
      const cells = prop.tiles.map((_, i) => [x, y - (prop.tiles.length - 1 - i)] as const);
      const blocking = prop.mode === 'tall' ? cells.slice(-1) : cells;
      if (blocking.some(([cx, cy]) => reserved.has(key(cx, cy)))) continue;
      // tall 위 칸(가림)이 건물 위로 가지 않게
      if (cells.some(([cx, cy]) => parts.buildings.some((b) => inRect(ox + cx, oy + cy, b)))) continue;
      parts.props.push(prop);
      occupied.add(key(x, y));
    }
  }
  // 격자 사이 칸에 꽃 화분 (대각선으로만 이웃해서 길은 막지 않는다)
  const decor = FLAT_DECOR[theme];
  if (decor.length > 0) {
    for (let y = INNER.y0 + 3; y <= INNER.y1 - 1; y += LATTICE) {
      for (let x = INNER.x0 + 2; x <= INNER.x1 - 1; x += LATTICE) {
        if (reserved.has(key(x, y)) || occupied.has(key(x, y + 1)) || occupied.has(key(x, y))) continue;
        parts.props.push(pot(ox + x, oy + y, decor[(x + y) % decor.length]!));
      }
    }
  }
  return parts;
}

/**
 * 뒷문 자리 (위·아래 변): 가운데부터 좌우로 옮겨 가며, 개구부와 안쪽 2칸이 건물(+둘레 1칸)에 닿지 않는 첫 자리.
 * 지역 좌표의 울타리 줄과 건물 사각형 [x, y, w, h]
 */
function backGateStart(ring: TileRect, side: Side, buildings: ReadonlyArray<readonly [number, number, number, number]>): number {
  const length = side === 'top' || side === 'bottom' ? ring.widthTiles : ring.heightTiles;
  const center = (length - GATE_WIDTH) / 2;
  const [dx, dy] = INWARD[side];
  const cellsOfSide = sideCells(ring, side);
  // 문이 이 변 가까이(문 앞 칸이 울타리 줄이거나 바로 안쪽) 있으면 뒷문을 그 문 앞에 연다
  const index = cellsOfSide.findIndex(([x, y]) =>
    buildings.some((bd) => {
      const front = bd[1] + bd[3];
      return x === bd[0] + Math.floor(bd[2] / 2) && y - front >= 0 && y - front <= 1;
    }),
  );
  if (index >= 0) {
    return Math.min(Math.max(index - 1, 2), length - 2 - GATE_WIDTH);
  }
  for (const shift of [0, -2, 2, -4, 4, -6, 6, -8, 8, -10, 10]) {
    const start = center + shift;
    if (start < 2 || start + GATE_WIDTH > length - 2) continue;
    const cells = cellsOfSide.slice(start, start + GATE_WIDTH);
    const clear = cells.every(([x, y]) =>
      [0, 1, 2].every(
        (k) => !buildings.some((b) => inLocal(x + k * dx, y + k * dy, [b[0] - 1, b[1] - 1, b[2] + 2, b[3] + 2])),
      ),
    );
    if (clear) return start;
  }
  return center;
}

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

const FLOOR_TILES: Record<Exclude<FloorKind, 'asphalt'>, NineSlice> = { grass: GRASS, plaza: PLAZA, grey: GREY_FLOOR };

/** 레이아웃 → 레이어 5장 (순수 함수, Phaser 없음). 그림만 만든다 — 충돌은 collision.ts */
export function composeTown(layout: TownLayout): TownMap {
  const { width: W, height: H } = layout;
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

  // 바닥: 인도(경계석 자동) + 도로(가운데 점선)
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

  // 횡단보도: 교차로에 붙은 도로 칸
  for (const v of layout.roads.filter((r) => r.heightTiles > r.widthTiles)) {
    for (const h of layout.roads.filter((r) => r.widthTiles > r.heightTiles)) {
      for (const y of [h.tileY - 1, h.tileY + h.heightTiles]) {
        for (let x = v.tileX; x < v.tileX + v.widthTiles; x++) {
          if (isRoad(x, y) && !isIntersection(x, y)) {
            const i = x - v.tileX;
            const cw = CROSSWALK.onVerticalRoad;
            layers.deco[y]![x] = i === 0 ? cw.left : i === v.widthTiles - 1 ? cw.right : cw.middle;
          }
        }
      }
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

  for (const f of layout.floors) {
    if (f.kind === 'asphalt') {
      const bottom = f.rect.tileY + f.rect.heightTiles - 1;
      for (let y = f.rect.tileY; y <= bottom; y++) {
        for (let x = f.rect.tileX; x < f.rect.tileX + f.rect.widthTiles; x++) {
          layers.ground[y]![x] = ROAD.plain;
        }
      }
    } else {
      paintNineSlice(layers.ground, f.rect, FLOOR_TILES[f.kind]);
    }
  }
  // 출입구 바닥(밝은 보도블록), 주차 칸 P
  for (const g of layout.gates) {
    for (const [x, y] of g.floorCells) layers.ground[y]![x] = g.floorTile;
  }
  for (const s of layout.parkingSlots) layers.ground[s.y]![s.x] = ROAD.parking;
  for (const f of layout.fountains) paintNineSlice(layers.objects, f, WATER);

  for (const b of layout.buildings) {
    paintBuilding(layers, b, b.style);
    // 문 앞 1칸 매트
    const d = doorTile(b);
    layers.deco[d.tileY + 1]![d.tileX] = DOOR_MAT;
  }

  for (const p of layout.props) {
    const n = p.tiles.length;
    p.tiles.forEach((tile, i) => {
      const y = p.y - (n - 1 - i);
      const layer: LayerName = p.mode === 'tall' && i < n - 1 ? 'above' : 'objects';
      layers[layer][y]![p.x] = tile;
    });
  }
  for (const [x, y] of layout.wires) layers.above[y]![x] = WIRE;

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
 * - 건물은 자기 지구 울타리 안, 서로 겹치지 않게, 문 앞 칸은 비어 있게
 * - 회사 블록마다 출입구 2개 이상(최소 폭 이상), 버스 정류장 앞 칸은 비어 있게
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
  layout.buildings.forEach((b, i) => {
    const where = `building ${b.companyId}`;
    const district = layout.districts.find((d) => d.key === b.district);
    const inner = district && {
      tileX: district.rect.tileX + 2,
      tileY: district.rect.tileY + 2,
      widthTiles: district.rect.widthTiles - 4,
      heightTiles: district.rect.heightTiles - 4,
    };
    if (!inner || b.tileX < inner.tileX || b.tileY < inner.tileY || b.tileX + b.widthTiles > inner.tileX + inner.widthTiles || b.tileY + b.heightTiles > inner.tileY + inner.heightTiles) {
      problems.push(`${where}: outside district ${b.district}`);
    }
    for (const o of layout.buildings.slice(i + 1)) {
      const overlap = b.tileX < o.tileX + o.widthTiles && o.tileX < b.tileX + b.widthTiles && b.tileY < o.tileY + o.heightTiles && o.tileY < b.tileY + b.heightTiles;
      if (overlap) problems.push(`${where}: overlaps ${o.companyId}`);
    }
    const door = doorTile(b);
    const front = `${door.tileX},${door.tileY + 1}`;
    if (blocked.has(front) || layout.buildings.some((o) => inRect(door.tileX, door.tileY + 1, o))) {
      problems.push(`${where}: door front blocked`);
    }
  });
  for (const d of layout.districts.filter((x) => x.kind === 'company')) {
    const gates = layout.gates.filter((g) => g.district === d.key);
    if (gates.length < 2 || gates.some((g) => g.cells.length < MIN_GATE_WIDTH) || !gates.some((g) => g.main)) {
      problems.push(`district ${d.key}: needs main + back gate`);
    }
  }
  const stand = [Math.floor(layout.busStop.stand.x / TILE), Math.floor(layout.busStop.stand.y / TILE)] as const;
  if (blocked.has(`${stand[0]},${stand[1]}`)) problems.push('bus stop: stand blocked');
  if (problems.length > 0) {
    throw new Error(`invalid layout: ${problems.join('; ')}`);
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
