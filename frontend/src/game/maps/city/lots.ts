import type { CompanyDomain, CompanyTier } from '../../../api/types';
import { BUILDING_SIZE } from '../../config/buildings';
import type { TileRect } from '../../config/world';
import type { LotFill, RegionPreset } from './presets';
import { mulberry32, randInt, weighted, type Rand } from './random';
import { isMerged, type RoadNetwork } from './roads';
import type { TerrainMask } from './terrain';

/** 블록: 도로로 둘러싸인 땅 사각형. 둘레 1칸은 인도(NPC 길), 안쪽에 필지 줄 */
export interface Block {
  id: number;
  /** 둘레 인도 포함 */
  rect: TileRect;
  /** 둘레 안쪽 (필지) */
  inner: TileRect;
  /** 이웃 블록 순서 (뱀 모양) — 같은 분야 회사가 이웃 블록에 모이게 */
  chain: number;
}

/** 필지 줄: 문이 같은 줄(doorY)에 오는 건물 띠. 문 앞(doorY+1)은 둘레 인도(길가) 또는 골목 */
export interface LotRow {
  block: number;
  x0: number;
  x1: number;
  doorY: number;
  height: number;
  /** 문 앞이 블록 둘레 인도(길가)면 true, 골목이면 false */
  street: boolean;
}

export type LotKind = 'company' | 'filler' | 'park' | 'parking';

/** 필지 1개 (건물 + 문 앞 인도 1줄까지) */
export interface Lot {
  kind: LotKind;
  rect: TileRect;
  block: number;
  street: boolean;
  /** 건물 자리 (회사·일반 건물). 공원·주차장은 null */
  building: TileRect | null;
  companyId: string | null;
}

/** 배치할 회사 (레이아웃에 필요한 부분) */
export interface LotCompany {
  id: string;
  domain: CompanyDomain;
  tier: CompanyTier;
}

const ROW_GAP = 1;
/** 회사 사이 가게 폭 */
const SHOP_W = 3;
/** 길가 회사 뒤에 가게를 끼울 확률 (길가 자리는 회사가 먼저 써야 해서 낮게) */
const SHOP_CHANCE = 0.6;
const ALLEY = 2;
const MIN_BLOCK = { w: 8, h: 7 } as const;

/** 땅(도로 아님) 칸 */
function freeGrid(mask: TerrainMask, roads: readonly TileRect[]): boolean[][] {
  const g = mask.map((row) => [...row].map((c) => c === '.'));
  for (const r of roads) {
    for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) g[y]![x] = false;
  }
  return g;
}

/** 사각형 안에서 모두 땅인 가장 큰 사각형 (히스토그램) */
function largestFreeRect(free: boolean[][], area: TileRect): TileRect | null {
  const heights = new Array<number>(area.widthTiles).fill(0);
  let best: TileRect | null = null;
  let bestArea = 0;
  for (let y = area.tileY; y < area.tileY + area.heightTiles; y++) {
    for (let i = 0; i < area.widthTiles; i++) heights[i] = free[y]?.[area.tileX + i] ? heights[i]! + 1 : 0;
    const stack: number[] = [];
    for (let i = 0; i <= area.widthTiles; i++) {
      const hgt = i === area.widthTiles ? 0 : heights[i]!;
      while (stack.length > 0 && heights[stack[stack.length - 1]!]! >= hgt) {
        const top = stack.pop()!;
        const left = stack.length > 0 ? stack[stack.length - 1]! + 1 : 0;
        const width = i - left;
        const hh = heights[top]!;
        if (width * hh > bestArea) {
          bestArea = width * hh;
          best = { tileX: area.tileX + left, tileY: y - hh + 1, widthTiles: width, heightTiles: hh };
        }
      }
      stack.push(i);
    }
  }
  return best;
}

/** 도로망 격자 칸 → 블록 (합친 칸은 한 블록, 지형에 걸리면 땅만 남긴 가장 큰 사각형) */
export function buildBlocks(network: RoadNetwork, mask: TerrainMask): Block[] {
  const free = freeGrid(mask, network.roads);
  const cols = network.columns.length;
  const rows = network.rows.length;
  const parent = Array.from({ length: cols * rows }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols && isMerged(network, [c, r], [c + 1, r])) parent[find(r * cols + c + 1)] = find(r * cols + c);
      if (r + 1 < rows && isMerged(network, [c, r], [c, r + 1])) parent[find((r + 1) * cols + c)] = find(r * cols + c);
    }
  }
  const groups = new Map<number, Array<[number, number]>>();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) groups.set(find(r * cols + c), [...(groups.get(find(r * cols + c)) ?? []), [c, r]]);

  const raw: Array<{ rect: TileRect; key: [number, number] }> = [];
  for (const cells of groups.values()) {
    const c0 = Math.min(...cells.map((x) => x[0]));
    const c1 = Math.max(...cells.map((x) => x[0]));
    const r0 = Math.min(...cells.map((x) => x[1]));
    const r1 = Math.max(...cells.map((x) => x[1]));
    const area: TileRect = {
      tileX: network.columns[c0]!.start,
      tileY: network.rows[r0]!.start,
      widthTiles: network.columns[c1]!.end - network.columns[c0]!.start + 1,
      heightTiles: network.rows[r1]!.end - network.rows[r0]!.start + 1,
    };
    const rect = largestFreeRect(free, area);
    if (!rect) continue;
    // 아래 둘레 인도 밑은 걸을 수 있는 땅이어야 한다 (길가 회사 문 앞에 선 캐릭터 발이 지형에 걸리지 않게)
    const below = rect.tileY + rect.heightTiles;
    const landBelow = (y: number) => [...(mask[y] ?? '')].slice(rect.tileX, rect.tileX + rect.widthTiles).every((c) => c === '.');
    if (!landBelow(below)) rect.heightTiles -= 1;
    if (rect.widthTiles < MIN_BLOCK.w || rect.heightTiles < MIN_BLOCK.h) continue;
    raw.push({ rect, key: [c0, r0] });
  }
  // 뱀 모양 순서: 행마다 왼→오, 다음 행은 오→왼
  raw.sort((a, b) => a.key[1] - b.key[1] || (a.key[1] % 2 === 0 ? a.key[0] - b.key[0] : b.key[0] - a.key[0]));
  return raw.map(({ rect }, i) => ({
    id: i,
    rect,
    inner: { tileX: rect.tileX + 1, tileY: rect.tileY + 1, widthTiles: rect.widthTiles - 2, heightTiles: rect.heightTiles - 2 },
    chain: i,
  }));
}

/**
 * 8칸 길가 줄 후보 순서: 빈 띠가 안 생기는 블록 먼저, 그다음 광장에서 가까운(뱀 순서) 블록
 */
export function tallCandidates(blocks: readonly Block[], startBlock: number): Block[] {
  const start = blocks.find((b) => b.id === startBlock)?.chain ?? 0;
  const n = Math.max(1, blocks.length);
  const waste = (b: Block) => {
    const h = b.inner.heightTiles;
    return h <= TALL_ROW + 1 || h - TALL_ROW - ALLEY >= ROW_MIN ? 0 : 1;
  };
  return blocks
    .filter((b) => b.id !== startBlock && b.inner.heightTiles >= TALL_ROW)
    .sort((a, b) => waste(a) - waste(b) || ((a.chain - start + n) % n) - ((b.chain - start + n) % n));
}

/** 줄 높이 한도: 큰 회사(LARGE 8칸)가 들어갈 길가 줄 / 보통 줄 */
const TALL_ROW = 8;
const ROW_MAX = 6;
const ROW_MIN = 4;

/**
 * 블록 안 필지 줄 높이 (아래 = 길가 줄부터, 줄 사이 골목 2칸). 줄을 낮게 여러 개로 나눠 화면에 건물이 많이 보이게 한다.
 * tall이면 길가 줄을 8칸으로 (대기업·중견 자리)
 */
export function rowHeights(innerH: number, tall = false, force = false): number[] {
  // 8칸 줄 위에 남는 땅이 줄 하나도 못 되면 빈 띠가 생기니 그때는 낮은 줄로 나눈다 (force면 그래도 8칸)
  if (tall && innerH >= TALL_ROW && (force || innerH <= TALL_ROW + 1 || innerH - TALL_ROW - ALLEY >= ROW_MIN)) {
    const rest = innerH - TALL_ROW - ALLEY;
    return rest >= ROW_MIN ? [TALL_ROW, ...rowHeights(rest)] : [TALL_ROW];
  }
  const k = Math.max(1, Math.floor((innerH + ALLEY) / (ROW_MIN + ALLEY)));
  const usable = innerH - ALLEY * (k - 1);
  if (k === 1) return [Math.min(usable, TALL_ROW)];
  // 길가 줄(맨 아래)을 먼저 6칸까지 높이고(중견 자리) 나머지 줄은 고르게 (4칸 이상, 6칸까지, 그 이상은 위 여백)
  const bottom = Math.min(ROW_MAX, usable - ROW_MIN * (k - 1));
  const rest = usable - bottom;
  const base = Math.floor(rest / (k - 1));
  return [bottom, ...Array.from({ length: k - 1 }, (_, i) => Math.min(ROW_MAX, base + (i < rest - base * (k - 1) ? 1 : 0)))];
}

/**
 * 블록 안쪽을 필지 줄로 나눈다. tall에 든 블록은 길가 줄을 8칸으로 (대기업·중견 자리, 남는 띠가 생겨도)
 */
export function subdivideLots(blocks: readonly Block[], skip: ReadonlySet<number> = new Set(), tall: ReadonlySet<number> = new Set()): LotRow[] {
  const rows: LotRow[] = [];
  for (const b of blocks) {
    if (skip.has(b.id)) continue;
    let doorY = b.inner.tileY + b.inner.heightTiles - 1;
    rowHeights(b.inner.heightTiles, tall.has(b.id), true).forEach((height, i) => {
      rows.push({ block: b.id, x0: b.inner.tileX, x1: b.inner.tileX + b.inner.widthTiles - 1, doorY, height, street: i === 0 });
      doorY -= height + ALLEY;
    });
  }
  return rows;
}

/**
 * 건물 윗변: 길가 줄은 아래(문 앞 = 둘레 인도)에 붙이고, 골목 줄은 위에 붙인다 (등이 블록 둘레에 닿고 앞마당이 골목으로 열린다)
 */
function buildingTop(row: LotRow, h: number): number {
  return row.street ? row.doorY - h + 1 : row.doorY - row.height + 1;
}

function lotRect(row: LotRow, x: number, w: number, gap = ROW_GAP): TileRect {
  const right = Math.min(row.x1, x + w - 1 + gap);
  return { tileX: x, tileY: row.doorY - row.height + 1, widthTiles: right - x + 1, heightTiles: row.height + 1 };
}

/** 줄마다 다음 빈 x */
export type RowCursor = Map<LotRow, number>;

/** 키 큰 회사 (MID·LARGE): 높은 줄을 먼저 차지한다 */
const BIG_H = 6;
/** 골목 줄은 길가보다 이만큼(칸) 먼 것으로 친다 → 길가 우선 */
const ALLEY_PENALTY = 14;
/** 줄 높이 - 건물 높이 1칸당 거리 벌점 */
const WASTE_PENALTY = 3;

/**
 * 회사 → 필지 (2단계):
 * 1) 키 큰 회사(MID·LARGE)를 분야별로 묶어 광장 블록부터 뱀 순서로 높은 줄에 (길가 우선)
 * 2) 나머지 회사는 분야마다 그 분야 큰 건물 무리(없으면 다음 빈 길가) 가까운 줄부터 → 같은 분야가 이웃 필지에 모인다.
 * 길가 회사 사이에는 작은 가게를 끼워 넣는다
 */
export function assignCompaniesToLots(
  companies: readonly LotCompany[],
  rows: readonly LotRow[],
  blocks: readonly Block[],
  startBlock: number,
  seed = 0,
): { lots: Lot[]; cursor: RowCursor } {
  const rand = mulberry32(seed ^ 0x5409);
  const chainOf = new Map(blocks.map((b) => [b.id, b.chain]));
  const start = chainOf.get(startBlock) ?? 0;
  const n = Math.max(1, blocks.length);
  const order = (r: LotRow) => ((chainOf.get(r.block)! - start + n) % n) * 10 + (r.street ? 0 : 5) + (r.doorY % 5) / 10;
  const chainRows = [...rows].sort((p, q) => order(p) - order(q));

  const count = new Map<CompanyDomain, number>();
  for (const c of companies) count.set(c.domain, (count.get(c.domain) ?? 0) + 1);
  const area = (c: LotCompany) => BUILDING_SIZE[c.tier].w * BUILDING_SIZE[c.tier].h;
  const byDomain = (p: LotCompany, q: LotCompany) =>
    count.get(q.domain)! - count.get(p.domain)! || p.domain.localeCompare(q.domain) || area(q) - area(p) || p.id.localeCompare(q.id);

  const lots: Lot[] = [];
  const cursor: RowCursor = new Map(rows.map((r) => [r, r.x0]));
  const fits = (r: LotRow, c: LotCompany) => BUILDING_SIZE[c.tier].h <= r.height && cursor.get(r)! + BUILDING_SIZE[c.tier].w - 1 <= r.x1;
  const place = (row: LotRow, c: LotCompany) => {
    const x = cursor.get(row)!;
    const { w, h } = BUILDING_SIZE[c.tier];
    lots.push({
      kind: 'company',
      rect: lotRect(row, x, w),
      block: row.block,
      street: row.street,
      building: { tileX: x, tileY: buildingTop(row, h), widthTiles: w, heightTiles: h },
      companyId: c.id,
    });
    cursor.set(row, x + w + ROW_GAP);
    // 길가 회사 사이사이 작은 가게 (상가 거리처럼, 화면에 건물이 많이 보이게)
    const sx = x + w + ROW_GAP;
    if (row.street && sx + SHOP_W - 1 <= row.x1 && rand() < SHOP_CHANCE) {
      const sh = Math.max(3, Math.min(row.height, 5));
      lots.push({
        kind: 'filler',
        rect: lotRect(row, sx, SHOP_W),
        block: row.block,
        street: true,
        building: { tileX: sx, tileY: buildingTop(row, sh), widthTiles: SHOP_W, heightTiles: sh },
        companyId: null,
      });
      cursor.set(row, sx + SHOP_W + ROW_GAP);
    }
  };

  // 1) 키 큰 회사
  const anchors = new Map<CompanyDomain, Array<[number, number]>>();
  // 길가 줄 먼저 (광장에서 가까운 순), 그다음 골목 줄
  const streetFirst = [...chainRows.filter((r) => r.street), ...chainRows.filter((r) => !r.street)];
  for (const c of companies.filter((x) => BUILDING_SIZE[x.tier].h >= BIG_H).sort(byDomain)) {
    const row = streetFirst.find((r) => fits(r, c));
    if (!row) throw new Error(`no lot for ${c.id} (${c.tier})`);
    const x = cursor.get(row)!;
    place(row, c);
    anchors.set(c.domain, [...(anchors.get(c.domain) ?? []), [x + BUILDING_SIZE[c.tier].w / 2, row.doorY]]);
  }

  // 2) 나머지: 분야 무리 가까운 줄부터
  const rest = companies.filter((x) => BUILDING_SIZE[x.tier].h < BIG_H).sort(byDomain);
  const domains = [...new Set(rest.map((c) => c.domain))];
  for (const domain of domains) {
    const list = rest.filter((c) => c.domain === domain);
    let pts = anchors.get(domain);
    if (!pts || pts.length === 0) {
      const first = chainRows.find((r) => r.street && fits(r, list[0]!)) ?? chainRows.find((r) => fits(r, list[0]!));
      if (!first) throw new Error(`no lot for ${list[0]!.id} (${list[0]!.tier})`);
      pts = [[cursor.get(first)!, first.doorY]];
    }
    const ax = pts.reduce((acc, p) => acc + p[0], 0) / pts.length;
    const ay = pts.reduce((acc, p) => acc + p[1], 0) / pts.length;
    const dist = (r: LotRow) => {
      const x = Math.min(Math.max(ax, cursor.get(r)!), r.x1);
      return Math.hypot(x - ax, r.doorY - ay) + (r.street ? 0 : ALLEY_PENALTY);
    };
    for (const c of list) {
      // 키가 맞는 줄일수록 좋다 (낮은 회사가 높은 줄에 들어가면 위가 빈 띠로 남는다)
      const cost = (r: LotRow) => dist(r) + (r.height - BUILDING_SIZE[c.tier].h) * WASTE_PENALTY;
      const row = rows.filter((r) => fits(r, c)).sort((p, q) => cost(p) - cost(q) || order(p) - order(q))[0];
      if (!row) throw new Error(`no lot for ${c.id} (${c.tier})`);
      place(row, c);
    }
  }
  return { lots, cursor };
}

/**
 * 남은 필지: 일반 건물(카페·편의점·아파트·은행·식당 — 진입 불가)·소공원·주차장으로 채운다.
 * 공원·주차장은 연달아 놓지 않는다 (화면이 비어 보이지 않게)
 */
export function fillRemainingLots(rows: readonly LotRow[], cursor: RowCursor, preset: RegionPreset, seed: number): Lot[] {
  const rand: Rand = mulberry32(seed ^ 0xf111e5);
  const lots: Lot[] = [];
  for (const row of rows) {
    let x = cursor.get(row) ?? row.x0;
    let last: LotFill | null = null;
    while (row.x1 - x + 1 >= 3) {
      const room = row.x1 - x + 1;
      let kind = weighted(rand, preset.fill);
      if (kind !== 'filler' && (last !== 'filler' || room < 5 || row.height < 4)) kind = 'filler';
      if (kind === 'filler') {
        const big = preset.industrial ? 2 : 0;
        let w = Math.min(room, randInt(rand, 3 + big, 4 + big));
        // 남는 폭이 3칸 미만이면 이번 건물이 마저 쓴다
        if (room - w < 3) w = room;
        // 일반 건물끼리는 벽을 붙여 짓는다 (상가 줄). 가끔 1칸 틈
        const gap = room - w >= 3 && rand() < 0.3 ? ROW_GAP : 0;
        // 줄 높이를 거의 다 채운다 (건물 위가 빈 띠로 남지 않게)
        const h = Math.max(3, row.height - (row.height >= 6 && rand() < 0.3 ? 1 : 0));
        lots.push({
          kind: 'filler',
          rect: lotRect(row, x, w, gap),
          block: row.block,
          street: row.street,
          building: { tileX: x, tileY: buildingTop(row, h), widthTiles: w, heightTiles: h },
          companyId: null,
        });
        x += w + gap;
      } else {
        const w = Math.min(room, randInt(rand, 4, kind === 'parking' ? 8 : 6));
        lots.push({ kind, rect: lotRect(row, x, w), block: row.block, street: row.street, building: null, companyId: null });
        x += w + ROW_GAP;
      }
      last = kind;
    }
  }
  return lots;
}
