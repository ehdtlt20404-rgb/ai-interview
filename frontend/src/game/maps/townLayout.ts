import type { CompanyDomain, CompanyTier } from '../../api/types';
import { BUILDING_SIZE, type BuildingConfig } from '../config/buildings';
import { DISTRICT_H, DISTRICT_W, MAP_TILES_H, MAP_TILES_W, ROADS, type TileRect } from '../config/world';
import { doorTile } from '../logic/geometry';
import { DISTRICTS, districtTitle, type District, type DistrictKey, type DistrictTheme, type Side } from './districts';
import {
  AWNING,
  BARRIER,
  BUSH,
  CAR,
  CROSSWALK,
  DOOR,
  FENCE,
  FLOWERS,
  GRASS,
  GREY_FLOOR,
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
  WIRE,
  type NineSlice,
  type WallStyle,
} from './urbanTiles';

/**
 * 마을 레이아웃 (Tiled 없이 코드로). 96×66 타일 = 3×3 구역(28×18) + 사이 4차선 대로.
 * 구역마다 buildDistrict()를 한 번씩 불러 만든다 (좌표를 하나하나 찍지 않는다).
 *
 *   구역 안 (지역 좌표): 0·27열, 0·17행 = 둘레 인도(NPC 길) / 1·26열, 1·16행 = 생울타리(입구만 뚫림)
 *                        2~25열 × 2~15행 = 지구 바닥(테마), 건물·소품
 *   입구는 가운데 광장 쪽. 입구 가까이 중소기업, 안쪽 중견기업, 가장 안쪽 대기업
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
  hedge: 'fence',
  barrier: 'fence',
  block: 'fence',
  bollard: 'sign',
  cone: 'sign',
  signpost: 'sign',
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
  kind: 'district' | 'town' | 'direction';
}

export interface TownLayout {
  width: number;
  height: number;
  roads: readonly TileRect[];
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

/** 분야 지구의 회사 id = 분야(kebab) + 규모. 예: DATA_AI + LARGE → data-ai-large */
export function domainCompanyId(domain: CompanyDomain, tier: CompanyTier): string {
  return `${domain.toLowerCase().replace(/_/g, '-')}-${tier.toLowerCase()}`;
}

/** 스타트업·SI 거리 회사 (카탈로그 순서) */
export const STREET_COMPANIES: readonly DistrictCompany[] = [
  { companyId: 'startup-launchpad', tier: 'STARTUP' },
  { companyId: 'startup-prompthouse', tier: 'STARTUP' },
  { companyId: 'startup-sproutapp', tier: 'STARTUP' },
  { companyId: 'si-nuri', tier: 'SI' },
  { companyId: 'si-hangyeol', tier: 'SI' },
];

// ----- 구역 안 지역 좌표 -----

/** 생울타리 줄 */
const HEDGE = { x0: 1, y0: 1, x1: DISTRICT_W - 2, y1: DISTRICT_H - 2 };
/** 지구 바닥 (생울타리 안쪽) */
const INNER = { x0: 2, y0: 2, x1: DISTRICT_W - 3, y1: DISTRICT_H - 3 };
const GATE_WIDTH = 4;
const BACK_GATE_WIDTH = 2;
const LATTICE = 3;

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

const inRect = (x: number, y: number, r: TileRect) =>
  x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;

/** 생울타리에서 뚫린 칸 (지역 좌표) */
function gateCells(side: Side, width: number): Array<[number, number]> {
  if (side === 'top' || side === 'bottom') {
    const y = side === 'top' ? HEDGE.y0 : HEDGE.y1;
    const x0 = DISTRICT_W / 2 - width / 2;
    return Array.from({ length: width }, (_, i) => [x0 + i, y]);
  }
  const x = side === 'left' ? HEDGE.x0 : HEDGE.x1;
  const y0 = DISTRICT_H / 2 - width / 2;
  return Array.from({ length: width }, (_, i) => [x, y0 + i]);
}

type DomainTier = 'SME' | 'MID' | 'LARGE';

/**
 * 분야 지구 건물 자리 (지역 좌표, 왼쪽 위). 문은 항상 아래를 보므로 문 앞 칸이 지구 바닥 안에 오도록 정한다.
 * 입구가 오른쪽이면 왼쪽 입구 배치를 좌우로 뒤집는다.
 */
function domainSlots(entrance: Side): Record<DomainTier, [number, number]> {
  const L = BUILDING_SIZE.LARGE;
  const M = BUILDING_SIZE.MID;
  const S = BUILDING_SIZE.SME;
  // 가운데에서 한 칸 오른쪽: 왼쪽 중견기업과 한 칸 띄운다
  const centerX = Math.floor((DISTRICT_W - L.w) / 2) + 1;
  const midY = Math.floor((DISTRICT_H - M.h) / 2) - 1;
  if (entrance === 'bottom') {
    return { LARGE: [centerX, INNER.y0], MID: [INNER.x0 + 1, midY], SME: [INNER.x1 - S.w, INNER.y1 - S.h - 1] };
  }
  if (entrance === 'top') {
    return { LARGE: [centerX, INNER.y1 - L.h], MID: [INNER.x0 + 1, midY], SME: [INNER.x1 - S.w, INNER.y0] };
  }
  // 입구 왼쪽 기준: 왼쪽(입구)부터 중소 → 중견 → 대기업
  const fromLeft: Record<DomainTier, [number, number]> = {
    SME: [INNER.x0 + 1, midY + 1],
    MID: [INNER.x0 + 1 + S.w + 3, midY],
    LARGE: [INNER.x1 - L.w + 1, midY - 1],
  };
  if (entrance === 'left') {
    return fromLeft;
  }
  const mirror = (tier: DomainTier): [number, number] => [DISTRICT_W - fromLeft[tier][0] - BUILDING_SIZE[tier].w, fromLeft[tier][1]];
  return { SME: mirror('SME'), MID: mirror('MID'), LARGE: mirror('LARGE') };
}

/** 스타트업·SI 거리 (입구 위): 위 줄 스타트업 3채(입구 양옆), 아래 줄 SI 2채 */
function streetSlots(): Array<[number, number]> {
  const st = BUILDING_SIZE.STARTUP;
  const si = BUILDING_SIZE.SI;
  const gateLeft = DISTRICT_W / 2 - GATE_WIDTH / 2;
  return [
    [INNER.x0 + 1, INNER.y0],
    [INNER.x0 + 1 + st.w + 1, INNER.y0],
    [gateLeft + GATE_WIDTH + 1, INNER.y0],
    [INNER.x0 + 2, INNER.y1 - si.h - 1],
    [INNER.x1 - si.w - 2, INNER.y1 - si.h - 1],
  ];
}

const FLOOR_OF: Partial<Record<DistrictTheme, FloorKind>> = {
  modern: 'grey',
  cafe: 'plaza',
  garden: 'grass',
  factory: 'asphalt',
  street: 'plaza',
  plaza: 'plaza',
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
    (x, y) => solid('car', x, y, CAR.greenTruck),
    (x, y) => solid('barrier', x, y, [BARRIER.orange]),
    (x, y) => tall('lamp', x, y, LAMP.street),
    (x, y) => solid('block', x, y, [PROP.stoneBlock]),
    (x, y) => solid('car', x, y, CAR.orangeVan),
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
  street: [
    (x, y) => tall('lamp', x, y, LAMP.lantern),
    (x, y) => solid('plant', x, y, [BUSH.potted]),
    (x, y) => solid('bench', x, y, [PROP.benchSmall]),
    (x, y) => pot(x, y, FLOWERS[2]),
    (x, y) => solid('mailbox', x, y, [PROP.mailbox]),
  ],
  plaza: [
    (x, y) => tall('tree', x, y, TREE.big),
    (x, y) => pot(x, y, FLOWERS[0]),
    (x, y) => solid('bush', x, y, [BUSH.round]),
    (x, y) => tall('tree', x, y, TREE.cypress),
    (x, y) => pot(x, y, FLOWERS[3]),
  ],
};

/** 격자 사이 꽃 화분 (1×1, 막힘). 공장·모던 지구는 비워 둔다 */
const FLAT_DECOR: Record<DistrictTheme, readonly number[]> = {
  modern: [],
  factory: [],
  cafe: [FLOWERS[0], FLOWERS[2]],
  garden: [FLOWERS[1], FLOWERS[3], FLOWERS[2]],
  classic: [FLOWERS[3]],
  street: [FLOWERS[2], FLOWERS[0]],
  plaza: [FLOWERS[1], FLOWERS[3]],
};

/** 생울타리 덤불 (테마별) */
const HEDGE_TILE: Record<DistrictTheme, number> = {
  modern: BUSH.potted,
  cafe: BUSH.round,
  garden: BUSH.orangeSmall,
  factory: BUSH.pine,
  classic: BUSH.round,
  street: BUSH.potted,
  plaza: BUSH.round,
};

export interface DistrictParts {
  floors: Floor[];
  fountains: TileRect[];
  buildings: PlacedBuilding[];
  props: Prop[];
  wires: Array<[number, number]>;
  routes: NpcRoute[];
  labels: MapLabel[];
}

const ARROWS: Record<string, string> = {
  '-1,-1': '↖',
  '0,-1': '↑',
  '1,-1': '↗',
  '-1,0': '←',
  '1,0': '→',
  '-1,1': '↙',
  '0,1': '↓',
  '1,1': '↘',
};

/** 광장 이정표 글자: 화살표 + 지구 이름 (오른쪽이면 이름 뒤에 화살표) */
function directionText(from: District, targets: readonly District[]): string {
  return [...targets]
    .sort((a, b) => a.col - b.col)
    .map((d) => {
      const arrow = ARROWS[`${Math.sign(d.col - from.col)},${Math.sign(d.row - from.row)}`] ?? '';
      return arrow === '→' ? `${d.label} ${arrow}` : `${arrow} ${d.label}`;
    })
    .join('  ');
}

/**
 * 구역 1칸을 만든다. origin·theme은 district에서, 회사는 companies 순서대로 자리에 넣는다.
 * 분야 지구: [SME, MID, LARGE], 스타트업·SI 거리: STREET_COMPANIES, 광장: []
 */
export function buildDistrict(district: District, companies: readonly DistrictCompany[]): DistrictParts {
  const ox = district.rect.tileX;
  const oy = district.rect.tileY;
  const theme = district.theme;
  const parts: DistrictParts = { floors: [], fountains: [], buildings: [], props: [], wires: [], routes: [], labels: [] };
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
      [ox + DISTRICT_W - 1, oy],
      [ox + DISTRICT_W - 1, oy + DISTRICT_H - 1],
      [ox, oy + DISTRICT_H - 1],
    ],
    closed: true,
    walkers: 2,
  });

  const floor = FLOOR_OF[theme];
  if (district.entrance === null) {
    // 광장: 생울타리 없이 사방이 열려 있다
    if (floor) {
      parts.floors.push({ rect: { tileX: ox + 1, tileY: oy + 1, widthTiles: DISTRICT_W - 2, heightTiles: DISTRICT_H - 2 }, kind: floor });
    }
  } else {
    if (floor) {
      parts.floors.push({ rect: { tileX: ox + INNER.x0, tileY: oy + INNER.y0, widthTiles: innerW, heightTiles: innerH }, kind: floor });
    }
    // 생울타리 + 입구(아치 기둥, 전깃줄, 간판) + 뒷문
    const entrance = district.entrance;
    const gate = gateCells(entrance, GATE_WIDTH);
    const back = gateCells(OPPOSITE[entrance], BACK_GATE_WIDTH);
    const open = new Set([...gate, ...back].map(([x, y]) => key(x, y)));
    const vertical = entrance === 'top' || entrance === 'bottom';
    const [gx0, gy0] = gate[0]!;
    const [gx1, gy1] = gate[gate.length - 1]!;
    const pillars = vertical ? [key(gx0 - 1, gy0), key(gx1 + 1, gy1)] : [key(gx0, gy0 - 1), key(gx1, gy1 + 1)];
    for (let y = HEDGE.y0; y <= HEDGE.y1; y++) {
      for (let x = HEDGE.x0; x <= HEDGE.x1; x++) {
        const onRing = y === HEDGE.y0 || y === HEDGE.y1 || x === HEDGE.x0 || x === HEDGE.x1;
        if (!onRing || open.has(key(x, y))) continue;
        if (pillars.includes(key(x, y))) {
          // 위·아래 입구는 가로등 기둥(위 칸이 아치), 옆 입구는 위 칸이 생울타리라 돌기둥
          parts.props.push(vertical ? tall('gate', ox + x, oy + y, LAMP.double) : solid('pillar', ox + x, oy + y, [PROP.stoneBlock]));
        } else {
          parts.props.push(solid('hedge', ox + x, oy + y, [HEDGE_TILE[theme]]));
        }
      }
    }
    // 입구 안쪽 2칸은 비워 둔다
    const dx = entrance === 'left' ? 1 : entrance === 'right' ? -1 : 0;
    const dy = entrance === 'top' ? 1 : entrance === 'bottom' ? -1 : 0;
    for (const [x, y] of gate) {
      reserved.add(key(x + dx, y + dy));
      reserved.add(key(x + 2 * dx, y + 2 * dy));
    }
    if (vertical) {
      for (const [x, y] of gate) parts.wires.push([ox + x, oy + y - 1]);
      parts.labels.push({ x: ox + DISTRICT_W / 2, y: oy + gy0 - 1, text: districtTitle(district), kind: 'district' });
    } else {
      parts.labels.push({ x: ox + gx0 + 0.5, y: oy + gy0 - 2, text: districtTitle(district), kind: 'district' });
    }
  }

  // 건물
  const entrance = district.entrance;
  const slots: Array<[number, number]> =
    district.key === 'STARTUP_SI'
      ? streetSlots()
      : entrance === null
        ? []
        : companies.map((c) => domainSlots(entrance)[c.tier as DomainTier]);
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

  // 광장: 분수, 벤치·가로등, 안내 표지판, 이정표
  if (district.key === 'PLAZA') {
    const fw = 6;
    const fh = 4;
    const fx = DISTRICT_W / 2 - fw / 2;
    const fy = 5;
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
    reserve(DISTRICT_W / 2 - 2, fy + fh, 4, DISTRICT_H - fy - fh);
    reserve(1, DISTRICT_H / 2 - 1, DISTRICT_W - 2, 2);
    const signX = DISTRICT_W / 2 + 2;
    const signY = fy + fh + 2;
    parts.props.push(tall('signpost', ox + signX, oy + signY, SIGNPOST));
    reserve(signX - 1, signY - 2, 3, 4);
    parts.labels.push({ x: ox + signX + 0.5, y: oy + signY - 1, text: '취업 마을', kind: 'town' });
    // 이정표: 위·아래·왼쪽·오른쪽 지구 방향
    const others = DISTRICTS.filter((d) => d.key !== district.key);
    const posts: Array<{ x: number; y: number; targets: District[] }> = [
      { x: DISTRICT_W / 2 + 5, y: 3, targets: others.filter((d) => d.row < district.row) },
      { x: DISTRICT_W / 2 + 5, y: DISTRICT_H - 2, targets: others.filter((d) => d.row > district.row) },
      { x: 3, y: DISTRICT_H / 2 - 2, targets: others.filter((d) => d.row === district.row && d.col < district.col) },
      { x: DISTRICT_W - 4, y: DISTRICT_H / 2 - 2, targets: others.filter((d) => d.row === district.row && d.col > district.col) },
    ];
    for (const p of posts) {
      if (p.targets.length === 0) continue;
      parts.props.push(tall('signpost', ox + p.x, oy + p.y, SIGNPOST));
      reserve(p.x - 1, p.y - 2, 3, 4);
      parts.labels.push({ x: ox + p.x + 0.5, y: oy + p.y - 1, text: directionText(district, p.targets), kind: 'direction' });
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

/** 대로 바깥 차선에 세운 차 (교차로·횡단보도 근처는 비운다) */
function parkedCars(roads: readonly TileRect[]): Prop[] {
  const cars = Object.values(CAR);
  const props: Prop[] = [];
  const vertical = roads.filter((r) => r.heightTiles > r.widthTiles);
  const horizontal = roads.filter((r) => r.widthTiles > r.heightTiles);
  const nearCrossing = (v: number, crossing: readonly TileRect[], axis: 'x' | 'y') =>
    crossing.some((c) => {
      const start = axis === 'y' ? c.tileY : c.tileX;
      const size = axis === 'y' ? c.heightTiles : c.widthTiles;
      return v >= start - 3 && v <= start + size + 2;
    });
  let i = 0;
  for (const r of vertical) {
    for (let y = r.tileY + 4; y < r.tileY + r.heightTiles - 2; y += 6) {
      if (nearCrossing(y, horizontal, 'y') || nearCrossing(y - 1, horizontal, 'y')) continue;
      const x = i % 2 === 0 ? r.tileX : r.tileX + r.widthTiles - 1;
      props.push(solid('car', x, y, cars[i % cars.length]!));
      i++;
    }
  }
  for (const r of horizontal) {
    for (let x = r.tileX + 4; x < r.tileX + r.widthTiles - 2; x += 6) {
      if (nearCrossing(x, vertical, 'x')) continue;
      const y = i % 2 === 0 ? r.tileY + 1 : r.tileY + r.heightTiles - 1;
      props.push(solid('car', x, y, cars[i % cars.length]!));
      i++;
    }
  }
  return props;
}

/** 지구별 회사 (분야 지구: SME·MID·LARGE) */
function companiesOf(district: District): DistrictCompany[] {
  if (district.key === 'PLAZA') return [];
  if (district.key === 'STARTUP_SI') return [...STREET_COMPANIES];
  const domain = district.key;
  return (['SME', 'MID', 'LARGE'] as const).map((tier) => ({ companyId: domainCompanyId(domain, tier), tier }));
}

function createTownLayout(): TownLayout {
  const parts = DISTRICTS.map((d) => buildDistrict(d, companiesOf(d)));
  return {
    width: MAP_TILES_W,
    height: MAP_TILES_H,
    roads: ROADS,
    districts: DISTRICTS,
    floors: parts.flatMap((p) => p.floors),
    fountains: parts.flatMap((p) => p.fountains),
    buildings: parts.flatMap((p) => p.buildings),
    props: [...parts.flatMap((p) => p.props), ...parkedCars(ROADS)],
    wires: parts.flatMap((p) => p.wires),
    npcRoutes: parts.flatMap((p) => p.routes),
    labels: parts.flatMap((p) => p.labels),
  };
}

export const TOWN_LAYOUT: TownLayout = createTownLayout();
/** 마을 건물 전체 (지구 순서) */
export const BUILDINGS: readonly PlacedBuilding[] = TOWN_LAYOUT.buildings;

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
export function composeTown(layout: TownLayout = TOWN_LAYOUT): TownMap {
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
          layers.ground[y]![x] = y === bottom && (x - f.rect.tileX) % 6 === 2 ? ROAD.parking : ROAD.plain;
        }
      }
    } else {
      paintNineSlice(layers.ground, f.rect, FLOOR_TILES[f.kind]);
    }
  }
  for (const f of layout.fountains) paintNineSlice(layers.objects, f, WATER);

  for (const b of layout.buildings) paintBuilding(layers, b, b.style);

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
