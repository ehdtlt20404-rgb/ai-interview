import { COMPANY_DOMAIN_LABEL, type CompanyDomain, type CompanyTier } from '../../api/types';
import { BUILDING_SIZE } from '../config/buildings';
import { DISTRICT_COLS, DISTRICT_H, DISTRICT_ROWS, DISTRICT_W, MAP_TILES_H, MAP_TILES_W, ROADS, districtOrigin } from '../config/world';
import { DOMAIN_THEME, PARK_COLOR, PLAZA_COLOR, type District, type Side } from './districts';
import { blockRowFits, buildDistrict, carsOn, curbSlots, type DistrictCompany, type DistrictParts, type TownLayout } from './townLayout';

/**
 * 지역 마을 (5-1g): 4×3 구역 = 중앙 광장 1 + 공원 1 + 회사 블록 10 (블록당 2~3채).
 * 같은 지역·회사·seed면 항상 같은 배치 (Math.random 없음).
 */

/** 레이아웃에 필요한 지역 정보 (GET /api/regions 일부) */
export interface RegionInfo {
  id: string;
  name: string;
}

/** 레이아웃에 필요한 회사 정보 (GET /api/companies?region= 일부) */
export interface RegionCompany {
  id: string;
  domain: CompanyDomain;
  tier: CompanyTier;
}

export const COMPANY_BLOCKS = DISTRICT_COLS * DISTRICT_ROWS - 2; // 10
export const MIN_PER_BLOCK = 2;
export const MAX_PER_BLOCK = 3;

/** 결정적 난수 [0, 1) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CompanyBlock {
  domain: CompanyDomain;
  companies: RegionCompany[];
}

/**
 * 회사 → 블록 10개. 분야마다 블록 수를 정하고(블록당 2~3곳, 합 10), 넓은 건물부터 폭이 가장 덜 찬 블록에 넣어
 * 대기업이 한 블록에 몰리지 않게 한다. 분야는 회사 수가 많은 순(특화 분야가 먼저)
 */
export function groupIntoBlocks(companies: readonly RegionCompany[]): CompanyBlock[] {
  const byDomain = new Map<CompanyDomain, RegionCompany[]>();
  // 받은 순서와 무관하게 같은 마을이 되도록 id 순으로
  for (const c of [...companies].sort((a, b) => a.id.localeCompare(b.id))) {
    byDomain.set(c.domain, [...(byDomain.get(c.domain) ?? []), c]);
  }
  const domains = [...byDomain.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  for (const [domain, list] of domains) {
    if (list.length < MIN_PER_BLOCK) {
      throw new Error(`domain ${domain} has ${list.length} companies (need ${MIN_PER_BLOCK}+)`);
    }
  }
  const blocks = new Map(domains.map(([d, list]) => [d, Math.ceil(list.length / MAX_PER_BLOCK)]));
  const total = () => [...blocks.values()].reduce((a, b) => a + b, 0);
  while (total() < COMPANY_BLOCKS) {
    // 블록당 회사가 가장 많은 분야를 한 블록 더 나눈다 (2곳 아래로는 안 나눔)
    const candidates = domains.filter(([d, list]) => (blocks.get(d)! + 1) * MIN_PER_BLOCK <= list.length);
    if (candidates.length === 0) break;
    const [d] = candidates.reduce((best, cur) =>
      cur[1].length / blocks.get(cur[0])! > best[1].length / blocks.get(best[0])! ? cur : best,
    );
    blocks.set(d, blocks.get(d)! + 1);
  }
  if (total() !== COMPANY_BLOCKS) {
    throw new Error(`cannot split ${companies.length} companies into ${COMPANY_BLOCKS} blocks`);
  }
  const out: CompanyBlock[] = [];
  for (const [domain, list] of domains) {
    const n = blocks.get(domain)!;
    const groups: RegionCompany[][] = Array.from({ length: n }, () => []);
    const capacity = groups.map((_, i) => Math.floor(list.length / n) + (i < list.length % n ? 1 : 0));
    const width = (g: RegionCompany[]) => g.reduce((acc, c) => acc + BUILDING_SIZE[c.tier].w, 0);
    const sorted = [...list].sort((a, b) => BUILDING_SIZE[b.tier].w - BUILDING_SIZE[a.tier].w || a.id.localeCompare(b.id));
    for (const c of sorted) {
      const open = groups.map((g, i) => ({ g, i })).filter(({ g, i }) => g.length < capacity[i]!);
      const target = open.reduce((best, cur) => (width(cur.g) < width(best.g) ? cur : best));
      target.g.push(c);
    }
    for (const g of groups) {
      // 블록 안 순서는 카탈로그 순서
      g.sort((a, b) => list.indexOf(a) - list.indexOf(b));
      out.push({ domain, companies: g });
    }
  }
  return out;
}

/** 블록 칸 → 정문 방향 (같은 줄이면 옆, 아니면 위·아래로 광장을 향한다) */
function entranceToward(col: number, row: number, plaza: { col: number; row: number }): Side {
  if (row === plaza.row) return col < plaza.col ? 'right' : 'left';
  return row < plaza.row ? 'bottom' : 'top';
}

const cellRect = (col: number, row: number) => {
  const o = districtOrigin(col, row);
  return { tileX: o.x, tileY: o.y, widthTiles: DISTRICT_W, heightTiles: DISTRICT_H };
};

/** 광장·공원·블록 자리 (seed로 정함). 블록은 광장에 가까운 칸부터, 회사가 많은 분야 블록부터 */
export function arrangeDistricts(blocks: readonly CompanyBlock[], seed: number): District[] {
  const rand = mulberry32(seed);
  const plaza = { col: 1 + Math.floor(rand() * 2), row: 1 };
  const cells: Array<{ col: number; row: number; tie: number }> = [];
  for (let row = 0; row < DISTRICT_ROWS; row++) {
    for (let col = 0; col < DISTRICT_COLS; col++) {
      if (col === plaza.col && row === plaza.row) continue;
      cells.push({ col, row, tie: rand() });
    }
  }
  const dist = (c: { col: number; row: number }) => Math.abs(c.col - plaza.col) + Math.abs(c.row - plaza.row);
  // 공원: 광장에서 2칸 이상 떨어진 칸 중 하나
  const far = cells.filter((c) => dist(c) >= 2);
  const park = far[Math.floor(rand() * far.length)]!;
  const blockCells = cells
    .filter((c) => c !== park)
    .sort((a, b) => dist(a) - dist(b) || a.tie - b.tie);

  const sameDomain = new Map<CompanyDomain, number>();
  for (const b of blocks) sameDomain.set(b.domain, (sameDomain.get(b.domain) ?? 0) + 1);
  const seen = new Map<CompanyDomain, number>();
  const districts: District[] = [
    {
      key: 'plaza',
      kind: 'plaza',
      domain: null,
      label: '중앙 광장',
      col: plaza.col,
      row: plaza.row,
      theme: 'plaza',
      entrance: null,
      color: PLAZA_COLOR,
      rect: cellRect(plaza.col, plaza.row),
    },
    {
      key: 'park',
      kind: 'park',
      domain: null,
      label: '호수 공원',
      col: park.col,
      row: park.row,
      theme: 'park',
      entrance: null,
      color: PARK_COLOR,
      rect: cellRect(park.col, park.row),
    },
  ];
  blocks.forEach((b, i) => {
    const cell = blockCells[i]!;
    const n = (seen.get(b.domain) ?? 0) + 1;
    seen.set(b.domain, n);
    const label = sameDomain.get(b.domain)! > 1 ? `${COMPANY_DOMAIN_LABEL[b.domain]} ${n}지구` : `${COMPANY_DOMAIN_LABEL[b.domain]} 지구`;
    districts.push({
      key: `b${i}`,
      kind: 'company',
      domain: b.domain,
      label,
      col: cell.col,
      row: cell.row,
      theme: DOMAIN_THEME[b.domain].theme,
      entrance: entranceToward(cell.col, cell.row, plaza),
      color: DOMAIN_THEME[b.domain].color,
      rect: cellRect(cell.col, cell.row),
    });
  });
  return districts.sort((a, b) => a.row - b.row || a.col - b.col);
}

/**
 * 지역 마을 레이아웃. 회사는 카탈로그 순서 그대로 받아도 되고(같은 입력 → 같은 배치), 블록당 2~3채.
 * 5-1f 규칙(울타리·출입구·주차 칸)은 buildDistrict가 그대로 적용하고, 검사는 validateLayout.
 */
export function buildRegionLayout(region: RegionInfo, companies: readonly RegionCompany[], seed: number): TownLayout {
  const blocks = groupIntoBlocks(companies);
  for (const b of blocks) {
    if (!blockRowFits(b.companies.map((c) => c.tier), DISTRICT_W)) {
      throw new Error(`block too wide: ${b.companies.map((c) => c.id).join(',')}`);
    }
  }
  const districts = arrangeDistricts(blocks, seed);
  const companiesOf = (d: District): DistrictCompany[] => {
    if (d.kind !== 'company') return [];
    const block = blocks[Number(d.key.slice(1))]!;
    return block.companies.map((c) => ({ companyId: c.id, tier: c.tier }));
  };
  const context = { districts, townName: region.name };
  const parts: DistrictParts[] = districts.map((d) => buildDistrict(d, companiesOf(d), context));
  const plaza = parts.find((p) => p.spawn && p.busStop)!;
  const lots = parts.flatMap((p) => p.parkingSlots);
  const curbs = curbSlots(ROADS);
  return {
    regionId: region.id,
    name: region.name,
    width: MAP_TILES_W,
    height: MAP_TILES_H,
    spawn: plaza.spawn!,
    busStop: plaza.busStop!,
    roads: ROADS,
    gates: parts.flatMap((p) => p.gates),
    parkingSlots: [...curbs, ...lots],
    districts,
    floors: parts.flatMap((p) => p.floors),
    fountains: parts.flatMap((p) => p.fountains),
    buildings: parts.flatMap((p) => p.buildings),
    props: [...parts.flatMap((p) => p.props), ...carsOn(curbs), ...carsOn(lots)],
    wires: parts.flatMap((p) => p.wires),
    npcRoutes: parts.flatMap((p) => p.routes),
    labels: parts.flatMap((p) => p.labels),
  };
}
