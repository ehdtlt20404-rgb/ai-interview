import { TILE, type TileRect } from '../../config/world';
import {
  carsOn,
  pot,
  solid,
  tall,
  type BusStop,
  type Floor,
  type MapLabel,
  type Neighborhood,
  type NpcRoute,
  type ParkingSlot,
  type Prop,
} from '../townLayout';
import { BUSH, FLOWERS, LAMP, PROP, SIGNPOST, TREE } from '../urbanTiles';
import type { Block, Lot, LotRow } from './lots';
import { mulberry32, type Rand } from './random';
import type { RoadLine } from './roads';
import type { TerrainMask } from './terrain';

/** 광장 최대 크기 (타일) */
export const PLAZA_MAX = { w: 20, h: 14 } as const;
/** 실제로 쓰는 광장 크기: 주변을 건물로 채워 거리가 비어 보이지 않게 최대보다 작게 */
const PLAZA_SIZE = { w: 16, h: 11 } as const;
const PLAZA_MIN = { w: 14, h: 10 } as const;
const MAX_NPC = 24;

/** 광장 블록: 광장이 들어갈 만한 블록 중 맵 가운데에 가장 가까운 것 */
export function choosePlazaBlock(blocks: readonly Block[], width: number, height: number): Block {
  const fits = blocks.filter((b) => b.inner.widthTiles >= PLAZA_MIN.w && b.inner.heightTiles >= PLAZA_MIN.h);
  const dist = (b: Block) => Math.hypot(b.rect.tileX + b.rect.widthTiles / 2 - width / 2, b.rect.tileY + b.rect.heightTiles / 2 - height / 2);
  const pool = fits.length > 0 ? fits : [...blocks].sort((a, b) => b.inner.widthTiles * b.inner.heightTiles - a.inner.widthTiles * a.inner.heightTiles).slice(0, 1);
  if (pool.length === 0) throw new Error('no block for plaza');
  return [...pool].sort((a, b) => dist(a) - dist(b) || a.id - b.id)[0]!;
}

/** 광장 블록에서 광장 왼쪽·오른쪽·위에 남는 띠 (일반 건물로 채운다) */
export function plazaSideStrips(block: Block, plaza: TileRect): TileRect[] {
  const inner = block.inner;
  const left = plaza.tileX - inner.tileX;
  const right = inner.tileX + inner.widthTiles - (plaza.tileX + plaza.widthTiles);
  const out: TileRect[] = [];
  if (left >= 4) out.push({ tileX: inner.tileX, tileY: inner.tileY, widthTiles: left - 1, heightTiles: inner.heightTiles });
  if (right >= 4) out.push({ tileX: plaza.tileX + plaza.widthTiles + 1, tileY: inner.tileY, widthTiles: right - 1, heightTiles: inner.heightTiles });
  // 광장 위 띠: 문 앞 1줄(인도)을 남기고 건물
  const top = plaza.tileY - inner.tileY;
  if (top >= 5) out.push({ tileX: plaza.tileX, tileY: inner.tileY, widthTiles: plaza.widthTiles, heightTiles: top - 1 });
  return out;
}

/** 광장 사각형: 블록 안쪽 아래 가운데, 최대 20×14 (입구 = 아래 길가) */
export function plazaRect(block: Block): TileRect {
  const w = Math.min(PLAZA_SIZE.w, block.inner.widthTiles);
  const h = Math.min(PLAZA_SIZE.h, block.inner.heightTiles);
  return {
    tileX: block.inner.tileX + Math.floor((block.inner.widthTiles - w) / 2),
    tileY: block.inner.tileY + block.inner.heightTiles - h,
    widthTiles: w,
    heightTiles: h,
  };
}

export interface PropInput {
  townName: string;
  blocks: readonly Block[];
  plazaBlock: Block;
  plaza: TileRect;
  /** 일반 건물로 채운 광장 옆 띠 (잔디를 깔지 않는다) */
  builtStrips: readonly TileRect[];
  lots: readonly Lot[];
  /** 필지 줄 (골목 소품 자리) */
  rows: readonly LotRow[];
  roads: readonly TileRect[];
  lines: readonly RoadLine[];
  terrain: TerrainMask;
  neighborhoods: readonly Neighborhood[];
  seed: number;
}

export interface PropOutput {
  floors: Floor[];
  fountains: TileRect[];
  props: Prop[];
  parkingSlots: ParkingSlot[];
  labels: MapLabel[];
  npcRoutes: NpcRoute[];
  spawn: { x: number; y: number };
  busStop: BusStop;
}

/** 필지에서 앞 인도 1줄·오른쪽 틈 1칸을 뺀 땅 (공원·주차장 바닥) */
function lotArea(lot: Lot): TileRect {
  return { tileX: lot.rect.tileX, tileY: lot.rect.tileY, widthTiles: Math.max(1, lot.rect.widthTiles - 1), heightTiles: lot.rect.heightTiles - 1 };
}

/** 광장: 바닥·분수·벤치·가로등·마을 표지판·버스 정류장(입구 왼쪽, 이름표 강조) */
function plazaProps(input: PropInput, out: PropOutput): void {
  const P = input.plaza;
  const inner = input.plazaBlock.inner;
  const x1 = P.tileX + P.widthTiles - 1;
  const y1 = P.tileY + P.heightTiles - 1;
  const cx = P.tileX + Math.floor(P.widthTiles / 2);
  out.floors.push({ rect: P, kind: 'plaza' });
  const leftBuilt = input.builtStrips.some((s) => s.tileX < P.tileX);
  const rightBuilt = input.builtStrips.some((s) => s.tileX > P.tileX);
  // 광장 블록의 남는 땅은 잔디 (건물로 채운 띠는 빼고)
  if (P.tileX > inner.tileX && !leftBuilt) out.floors.push({ rect: { tileX: inner.tileX, tileY: inner.tileY, widthTiles: P.tileX - inner.tileX, heightTiles: inner.heightTiles }, kind: 'grass' });
  if (x1 < inner.tileX + inner.widthTiles - 1 && !rightBuilt) {
    out.floors.push({ rect: { tileX: x1 + 1, tileY: inner.tileY, widthTiles: inner.tileX + inner.widthTiles - 1 - x1, heightTiles: inner.heightTiles }, kind: 'grass' });
  }
  const topBuilt = input.builtStrips.some((s) => s.tileY < P.tileY && s.tileX === P.tileX);
  if (P.tileY > inner.tileY && !topBuilt) out.floors.push({ rect: { tileX: P.tileX, tileY: inner.tileY, widthTiles: P.widthTiles, heightTiles: P.tileY - inner.tileY }, kind: 'grass' });

  const fh = P.heightTiles >= 12 ? 4 : 3;
  const fountain = { tileX: cx - 3, tileY: P.tileY + 2, widthTiles: 6, heightTiles: fh };
  out.fountains.push(fountain);
  out.spawn = { x: (P.tileX + P.widthTiles / 2) * TILE, y: (fountain.tileY + fh + 2 + 0.5) * TILE };
  out.props.push(
    solid('bench', fountain.tileX - 2, fountain.tileY + 1, [PROP.benchWood]),
    solid('bench', fountain.tileX + 7, fountain.tileY + 1, [PROP.benchWood]),
    tall('lamp', P.tileX + 1, P.tileY + 1, LAMP.double),
    tall('lamp', x1 - 1, P.tileY + 1, LAMP.double),
    pot(P.tileX + 1, y1 - 3, FLOWERS[0]),
    pot(x1 - 1, y1 - 3, FLOWERS[3]),
  );
  // 마을 이름 표지판 (오른쪽 아래)
  const signX = x1 - 2;
  out.props.push(tall('signpost', signX, y1 - 1, SIGNPOST));
  out.labels.push({ x: signX + 0.5, y: y1 - 2, text: input.townName, kind: 'town' });

  // 버스 정류장: 광장 입구(아래 가운데) 왼쪽. 표지판 앞(아래 칸)이 둘레 인도
  const bx = cx - 3;
  out.props.push(tall('busstop', bx, y1, SIGNPOST), solid('bench', bx - 1, y1, [PROP.benchSmall]), tall('lamp', bx - 3, y1, LAMP.street));
  out.labels.push({ x: bx + 0.5, y: y1 - 1, text: '🚌 버스 정류장 (E)', kind: 'bus' });
  out.busStop = { tile: [bx, y1], stand: { x: (bx + 0.5) * TILE, y: (y1 + 1.5) * TILE } };

  // 잔디 띠의 나무 (3칸 이상 띄워서)
  const strips = out.floors.filter((f) => f.kind === 'grass');
  for (const s of strips) {
    for (let y = s.rect.tileY + 2; y < s.rect.tileY + s.rect.heightTiles; y += 4) {
      for (let x = s.rect.tileX; x < s.rect.tileX + s.rect.widthTiles; x += 4) out.props.push(tall('tree', x, y, (x + y) % 2 === 0 ? TREE.big : TREE.cypress));
    }
  }
}

/** 소공원: 잔디 + 나무 1~2그루 + 벤치 */
function parkProps(lot: Lot, out: PropOutput): void {
  const a = lotArea(lot);
  out.floors.push({ rect: a, kind: 'grass' });
  const bottom = a.tileY + a.heightTiles - 1;
  out.props.push(tall('tree', a.tileX + 1, a.tileY + 2, TREE.big));
  if (a.widthTiles >= 6 && a.heightTiles >= 6) out.props.push(tall('tree', a.tileX + a.widthTiles - 2, bottom - 2, TREE.small));
  out.props.push(solid('bench', a.tileX + Math.floor(a.widthTiles / 2), bottom, [PROP.benchWood]));
  if (a.widthTiles >= 5) out.props.push(pot(a.tileX + a.widthTiles - 1, a.tileY, FLOWERS[1]));
}

/** 작은 광장: 광장 바닥 + 가로등·벤치·화분 (빈 필지가 비어 보이지 않게) */
function squareProps(lot: Lot, out: PropOutput): void {
  const a = lotArea(lot);
  out.floors.push({ rect: a, kind: 'plaza' });
  const bottom = a.tileY + a.heightTiles - 1;
  const mid = a.tileX + Math.floor(a.widthTiles / 2);
  out.props.push(tall('lamp', a.tileX, a.tileY + 1, LAMP.street));
  out.props.push(solid('bench', mid, a.tileY + Math.floor(a.heightTiles / 2), [PROP.benchSmall]));
  if (a.widthTiles >= 4) out.props.push(solid('plant', a.tileX + a.widthTiles - 1, a.tileY, [BUSH.potted]));
  if (a.heightTiles >= 5) out.props.push(pot(a.tileX + a.widthTiles - 1, bottom - 1, FLOWERS[0]));
}

/** 주차장: 아스팔트 + 아래 줄 주차 칸(P) 한 칸 건너 + 차는 주차 칸에만 */
function parkingProps(lot: Lot, out: PropOutput): void {
  const a = lotArea(lot);
  out.floors.push({ rect: a, kind: 'asphalt' });
  const bottom = a.tileY + a.heightTiles - 1;
  const slots: ParkingSlot[] = [];
  for (let x = a.tileX; x < a.tileX + a.widthTiles; x += 2) slots.push({ x, y: bottom, kind: 'lot' });
  out.parkingSlots.push(...slots);
  out.props.push(...carsOn(slots));
  if (a.heightTiles >= 5) out.props.push(solid('cone', a.tileX, a.tileY, [PROP.cone]));
}

/** 건물 사이 틈(문 줄): 가로등·나무·쓰레기통·화분을 돌아가며. 나무는 3칸 이상 띄운다 */
function gapProps(lots: readonly Lot[], taken: Set<string>, rand: Rand, out: PropOutput): void {
  const cycle = ['lamp', 'tree', 'trash', 'plant', 'lamp', 'none', 'tree', 'flowers'] as const;
  const trees = new Set<string>();
  const nearTree = (x: number, y: number) => {
    for (let k = -2; k <= 2; k++) if (trees.has(`${x + k},${y}`) || trees.has(`${x},${y + k}`)) return true;
    return false;
  };
  let i = Math.floor(rand() * cycle.length);
  for (const lot of lots) {
    if (!lot.building) continue;
    const x = lot.building.tileX + lot.building.widthTiles;
    const y = lot.building.tileY + lot.building.heightTiles - 1;
    if (x >= lot.rect.tileX + lot.rect.widthTiles || taken.has(`${x},${y}`) || taken.has(`${x},${y - 1}`)) continue;
    const kind = cycle[i++ % cycle.length]!;
    if (kind === 'none') continue;
    if (kind === 'tree') {
      if (nearTree(x, y)) continue;
      trees.add(`${x},${y}`);
      out.props.push(tall('tree', x, y, (x + y) % 3 === 0 ? TREE.cypress : TREE.big));
    } else if (kind === 'lamp') out.props.push(tall('lamp', x, y, LAMP.street));
    else if (kind === 'trash') out.props.push(solid('trash', x, y, [PROP.trashRed]));
    else if (kind === 'plant') out.props.push(solid('plant', x, y, [BUSH.potted]));
    else out.props.push(pot(x, y, FLOWERS[2]));
    taken.add(`${x},${y}`);
    // 틈 위쪽에도 나무·덤불 (키 큰 건물 사이)
    const ty = lot.building.tileY + 1;
    if (lot.building.heightTiles >= 5 && !taken.has(`${x},${ty}`) && !taken.has(`${x},${ty - 1}`) && !nearTree(x, ty)) {
      if ((x + ty) % 2 === 0) {
        trees.add(`${x},${ty}`);
        out.props.push(tall('tree', x, ty, TREE.small));
      } else out.props.push(solid('bush', x, ty, [BUSH.round]));
      taken.add(`${x},${ty}`);
    }
  }
}

/**
 * 골목 소품: 줄 바로 위 칸(골목 2칸 중 아래 칸)에 5칸마다 가로등·나무·벤치·화분.
 * 이 칸은 어느 문 앞도 아니고(문 앞은 골목 위 칸이나 줄 안), 위 칸이 비어 있어 골목은 막히지 않는다
 */
function alleyProps(rows: readonly LotRow[], taken: Set<string>, out: PropOutput): void {
  const cycle = ['lamp', 'tree', 'bench', 'plant', 'tree', 'trash'] as const;
  let i = 0;
  for (const r of rows) {
    const top = r.doorY - r.height + 1;
    const hasUpper = rows.some((u) => u.block === r.block && u.x0 === r.x0 && u.doorY === top - 3);
    if (!hasUpper) continue;
    const y = top - 1;
    for (let x = r.x0 + 1 + (r.doorY % 3); x <= r.x1 - 1; x += 4) {
      if (taken.has(`${x},${y}`) || taken.has(`${x},${y - 1}`)) continue;
      const kind = cycle[i++ % cycle.length]!;
      if (kind === 'lamp') out.props.push(tall('lamp', x, y, LAMP.street));
      else if (kind === 'tree') out.props.push(tall('tree', x, y, (x + y) % 2 === 0 ? TREE.small : TREE.cypress));
      else if (kind === 'bench') out.props.push(solid('bench', x, y, [PROP.benchSmall]));
      else if (kind === 'plant') out.props.push(solid('plant', x, y, [BUSH.potted]));
      else out.props.push(solid('trash', x, y, [PROP.trashRed]));
      taken.add(`${x},${y}`);
    }
  }
}

/** 대로(세로)의 바깥 차선 주차 칸 (교차로·횡단보도 앞뒤 3칸은 비운다) */
function curbSlots(roads: readonly TileRect[], lines: readonly RoadLine[], terrain: TerrainMask): ParkingSlot[] {
  // 다리 구간(물 위와 그 앞뒤 3칸)에는 세우지 않는다
  const arterialX = new Set(lines.filter((l) => l.axis === 'vertical' && l.arterial).map((l) => l.pos));
  const nearWater = (x: number, y: number) => {
    for (let dy = -3; dy <= 3; dy++) if (terrain[y + dy]?.[x] === '~') return true;
    return false;
  };
  const horizontal = roads.filter((r) => r.widthTiles > r.heightTiles);
  const near = (x: number, y: number) =>
    horizontal.some((h) => x >= h.tileX - 1 && x <= h.tileX + h.widthTiles && y >= h.tileY - 3 && y <= h.tileY + h.heightTiles + 2);
  const slots: ParkingSlot[] = [];
  for (const r of roads.filter((v) => v.heightTiles > v.widthTiles && arterialX.has(v.tileX))) {
    for (const x of [r.tileX, r.tileX + r.widthTiles - 1]) {
      for (let y = r.tileY + 3; y <= r.tileY + r.heightTiles - 3; y += 3) {
        if (near(x, y) || near(x, y - 1) || nearWater(x, y)) continue;
        slots.push({ x, y, kind: 'curb' });
      }
    }
  }
  return slots;
}

/** 블록 둘레 인도를 도는 사람들 (큰 블록부터, 블록마다 1명) */
function npcRoutes(blocks: readonly Block[]): NpcRoute[] {
  return [...blocks]
    .sort((a, b) => b.rect.widthTiles * b.rect.heightTiles - a.rect.widthTiles * a.rect.heightTiles || a.id - b.id)
    .slice(0, MAX_NPC)
    .map((b) => {
      const x0 = b.rect.tileX;
      const y0 = b.rect.tileY;
      const x1 = b.rect.tileX + b.rect.widthTiles - 1;
      const y1 = b.rect.tileY + b.rect.heightTiles - 1;
      return { points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const, closed: true, walkers: 1 };
    });
}

/** 소품·바닥·주차·이름표·NPC 길·스폰·버스 정류장 */
export function placeProps(input: PropInput): PropOutput {
  const rand = mulberry32(input.seed ^ 0x9a0b);
  const out: PropOutput = {
    floors: [],
    fountains: [],
    props: [],
    parkingSlots: [],
    labels: [],
    npcRoutes: [],
    spawn: { x: 0, y: 0 },
    busStop: { tile: [0, 0], stand: { x: 0, y: 0 } },
  };
  plazaProps(input, out);
  for (const lot of input.lots) {
    if (lot.kind === 'park') parkProps(lot, out);
    else if (lot.kind === 'parking') parkingProps(lot, out);
    else if (lot.kind === 'square') squareProps(lot, out);
  }
  const taken = new Set<string>();
  for (const p of out.props) p.tiles.forEach((_, i) => taken.add(`${p.x},${p.y - i}`));
  for (const f of out.floors) {
    for (let y = f.rect.tileY; y < f.rect.tileY + f.rect.heightTiles; y++) for (let x = f.rect.tileX; x < f.rect.tileX + f.rect.widthTiles; x++) taken.add(`${x},${y}`);
  }
  // 회사 문 앞 칸과 그 아래 칸(복귀 스폰 발 자리)은 비워 둔다
  for (const lot of input.lots) {
    if (lot.kind !== 'company' || !lot.building) continue;
    const dx = lot.building.tileX + Math.floor(lot.building.widthTiles / 2);
    const dy = lot.building.tileY + lot.building.heightTiles;
    taken.add(`${dx},${dy}`);
    taken.add(`${dx},${dy + 1}`);
  }
  gapProps(input.lots, taken, rand, out);
  alleyProps(input.rows, taken, out);
  const curb = curbSlots(input.roads, input.lines, input.terrain);
  out.parkingSlots.push(...curb);
  out.props.push(...carsOn(curb));
  out.npcRoutes = npcRoutes(input.blocks);
  for (const n of input.neighborhoods) out.labels.push({ x: n.center[0], y: n.center[1], text: n.label, kind: 'district' });
  return out;
}
