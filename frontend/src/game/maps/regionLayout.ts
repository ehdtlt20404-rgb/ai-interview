import type { CompanyDomain, CompanyTier } from '../../api/types';
import { MAP_TILES_H, MAP_TILES_W } from '../config/world';
import { buildingDensity } from './city/density';
import { buildBlocks, assignCompaniesToLots, fillRemainingLots, maxFillersFor, subdivideLots, tallCandidates, type Lot } from './city/lots';
import { clusterNeighborhoods } from './city/neighborhoods';
import { presetFor } from './city/presets';
import { choosePlazaBlock, placeProps, plazaRect, plazaSideStrips } from './city/props';
import { mulberry32, pick } from './city/random';
import { buildRoadNetwork } from './city/roads';
import { buildTerrainMask } from './city/terrain';
import { DOMAIN_THEME } from './themes';
import { FILLER_STYLES, styleFor, validateLayout, type FillerBuilding, type FillerKind, type PlacedBuilding, type TownLayout } from './townLayout';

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

const FILLER_KINDS: readonly FillerKind[] = ['cafe', 'store', 'apartment', 'bank', 'restaurant'];

/** 일반 건물 종류: 키 큰 건물은 아파트, 공장 지역은 공장이 많다 */
function fillerKind(rand: () => number, height: number, industrial: boolean): FillerKind {
  if (industrial && rand() < 0.5) return 'factory';
  if (height >= 6) return 'apartment';
  return pick(rand, FILLER_KINDS);
}

export interface LayoutStats {
  roads: number;
  blocks: number;
  lots: number;
  companies: number;
  fillers: number;
  /** 일반 건물 / 건물 전체 */
  fillerRatio: number;
  density: number;
}

/**
 * 지역 마을 (도시형): 지형 마스크 → 도로망 → 블록·필지 → 회사(길가 필지 우선, 분야별로 이웃 필지에) → 남은 필지(일반 건물 25% 이하·공원·주차장·작은 광장) →
 * 소품 → validateLayout. 모든 단계가 순수 함수이고 seed로 결정적 (같은 입력 → 같은 마을, 회사 목록 순서와 무관)
 */
export function buildRegionLayout(region: RegionInfo, companies: readonly RegionCompany[], seed: number): TownLayout {
  const W = MAP_TILES_W;
  const H = MAP_TILES_H;
  const preset = presetFor(region.id);
  const terrain = buildTerrainMask(preset, seed, W, H);
  const network = buildRoadNetwork(terrain, preset, seed);
  const blocks = buildBlocks(network, terrain.mask);
  const plazaBlock = choosePlazaBlock(blocks, W, H);
  const plaza = plazaRect(plazaBlock);
  const sorted = [...companies].sort((a, b) => a.id.localeCompare(b.id));
  // 길가 8칸 줄(대기업·중견 자리)은 필요한 만큼만: 대기업 수부터 시작해 회사가 다 들어갈 때까지 늘린다.
  // 8칸 줄은 위가 비기 쉬워 적을수록 화면에 건물이 많이 보인다
  const candidates = tallCandidates(blocks, plazaBlock.id);
  const plan = (k: number) => {
    const rows = subdivideLots(blocks, new Set([plazaBlock.id]), new Set(candidates.slice(0, k).map((b) => b.id)));
    return { rows, placed: assignCompaniesToLots(sorted, rows, blocks, plazaBlock.id) };
  };
  let planned: ReturnType<typeof plan> | null = null;
  const large = sorted.filter((c) => c.tier === 'LARGE').length;
  for (let k = Math.min(large, candidates.length); k <= candidates.length; k++) {
    try {
      planned = plan(k);
      break;
    } catch (e) {
      if (k === candidates.length) throw e;
    }
  }
  const { rows, placed } = planned!;
  // 광장 옆 띠: 작은 블록처럼 필지 줄로 나눠 일반 건물로 채운다
  const builtStrips = plazaSideStrips(plazaBlock, plaza);
  const stripRows = subdivideLots(builtStrips.map((inner) => ({ ...plazaBlock, inner })));
  // 일반 건물은 골목·모서리에만, 건물 전체의 25% 이하 (나머지는 공원·주차장·작은 광장)
  const fillLots = fillRemainingLots([...rows, ...stripRows], placed.cursor, preset, seed, maxFillersFor(sorted.length));
  const lots: Lot[] = [...placed.lots, ...fillLots];

  const byId = new Map(sorted.map((c) => [c.id, c]));
  const companyLots = placed.lots.filter((l) => l.building && l.companyId);
  const neighborhoods = clusterNeighborhoods(
    companyLots.map((l) => ({ companyId: l.companyId!, domain: byId.get(l.companyId!)!.domain, rect: l.building! })),
  );
  const hoodOf = new Map(neighborhoods.flatMap((n) => n.companyIds.map((id) => [id, n.id] as const)));
  const buildings: PlacedBuilding[] = companyLots.map((l) => {
    const c = byId.get(l.companyId!)!;
    return { ...l.building!, companyId: c.id, tier: c.tier, domain: c.domain, neighborhood: hoodOf.get(c.id)!, style: styleFor(DOMAIN_THEME[c.domain].theme, c.tier) };
  });
  const rand = mulberry32(seed ^ 0xb111d);
  const fillers: FillerBuilding[] = lots
    .filter((l) => l.kind === 'filler' && l.building)
    .map((l) => {
      const kind = fillerKind(rand, l.building!.heightTiles, preset.industrial ?? false);
      return { ...l.building!, kind, style: FILLER_STYLES[kind] };
    });

  const extras = placeProps({
    townName: region.name,
    blocks,
    plazaBlock,
    plaza,
    builtStrips,
    lots,
    rows: [...rows, ...stripRows],
    roads: network.roads,
    lines: network.lines,
    terrain: terrain.mask,
    neighborhoods,
    seed,
  });

  const layout: TownLayout = {
    regionId: region.id,
    name: region.name,
    width: W,
    height: H,
    spawn: extras.spawn,
    busStop: extras.busStop,
    terrain: terrain.mask,
    roads: network.roads,
    blocks: blocks.map((b) => b.rect),
    lots: lots.map((l) => ({ kind: l.kind, rect: l.rect, block: l.block, street: l.street, companyId: l.companyId })),
    plaza,
    parkingSlots: extras.parkingSlots,
    floors: extras.floors,
    fountains: extras.fountains,
    buildings,
    fillers,
    props: extras.props,
    wires: [],
    npcRoutes: extras.npcRoutes,
    labels: extras.labels,
    neighborhoods,
  };
  validateLayout(layout);
  return layout;
}

/** 로그·테스트용 수치: [TOWN] region= roads= blocks= lots= companies= fillers= density= */
export function layoutStats(layout: TownLayout): LayoutStats {
  return {
    roads: layout.roads.length,
    blocks: layout.blocks.length,
    lots: layout.lots.length,
    companies: layout.buildings.length,
    fillers: layout.fillers.length,
    fillerRatio: layout.fillers.length / Math.max(1, layout.buildings.length + layout.fillers.length),
    density: buildingDensity(layout).ratio,
  };
}
