import { COMPANY_DOMAIN_LABEL, COMPANY_TIERS, type CompanyTier } from '../../api/types';
import { TIER_SHORT } from '../config/buildings';
import { MAP_HEIGHT, MAP_WIDTH, TILE } from '../config/world';
import { findNeighborhoodAt, PLAZA_LABEL } from '../maps/city/neighborhoods';
import type { TerrainCode } from '../maps/city/terrain';
import type { PlacedBuilding, TownLayout } from '../maps/townLayout';

export interface MinimapSize {
  width: number;
  height: number;
}

/** 미니맵에 필요한 레이아웃 부분 */
export type MinimapLayout = Pick<TownLayout, 'buildings' | 'fillers' | 'neighborhoods' | 'lots' | 'plaza' | 'terrain' | 'roads'>;

/** 미니맵 위 픽셀(왼쪽 위 기준) → 월드 px. 미니맵 밖은 맵 가장자리로 붙인다 */
export function minimapToWorld(px: number, py: number, size: MinimapSize): { x: number; y: number } {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max - 1);
  return {
    x: clamp((px / size.width) * MAP_WIDTH, MAP_WIDTH),
    y: clamp((py / size.height) * MAP_HEIGHT, MAP_HEIGHT),
  };
}

/** 지형 한 줄 띠 (미니맵 그리기용, 땅 '.'은 빼고) */
export interface TerrainRun {
  x: number;
  y: number;
  width: number;
  code: Exclude<TerrainCode, '.'>;
}

/** 지형 마스크 → 행마다 같은 지형이 이어진 띠 (미니맵이 칸마다 사각형을 그리지 않게) */
export function terrainRuns(terrain: TownLayout['terrain']): TerrainRun[] {
  const out: TerrainRun[] = [];
  terrain.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const code = row[x] as TerrainCode;
      let end = x + 1;
      while (end < row.length && row[end] === code) end++;
      if (code !== '.') out.push({ x, y, width: end - x, code });
      x = end;
    }
  });
  return out;
}

export interface NeighborhoodSummary {
  key: string;
  title: string;
  /** 분야 (광장은 "광장") */
  field: string;
  /** 규모별 회사 수 (있는 규모만, 작은 회사부터) */
  counts: Array<{ tier: CompanyTier; label: string; n: number }>;
  total: number;
  /** "중소 1 · 중견 1 · 대기업 1" (회사가 없으면 "회사 없음") */
  countText: string;
}

function summarize(key: string, title: string, field: string, here: readonly PlacedBuilding[]): NeighborhoodSummary {
  const counts = COMPANY_TIERS.map((tier) => ({ tier, label: TIER_SHORT[tier], n: here.filter((b) => b.tier === tier).length })).filter(
    (c) => c.n > 0,
  );
  return {
    key,
    title,
    field,
    counts,
    total: here.length,
    countText: counts.length > 0 ? counts.map((c) => `${c.label} ${c.n}`).join(' · ') : '회사 없음',
  };
}

export type MinimapHover =
  | { kind: 'building'; building: PlacedBuilding }
  | { kind: 'neighborhood'; summary: NeighborhoodSummary }
  | { kind: 'road' };

/** 미니맵 위 마우스 자리 → 회사 건물 / 동네(findNeighborhoodAt) / 길 */
export function minimapHoverAt(px: number, py: number, size: MinimapSize, layout: MinimapLayout): MinimapHover {
  const world = minimapToWorld(px, py, size);
  const tx = Math.floor(world.x / TILE);
  const ty = Math.floor(world.y / TILE);
  const building = layout.buildings.find(
    (b) => tx >= b.tileX && tx < b.tileX + b.widthTiles && ty >= b.tileY && ty < b.tileY + b.heightTiles,
  );
  if (building) return { kind: 'building', building };
  const hit = findNeighborhoodAt(layout, world.x, world.y);
  if (!hit) return { kind: 'road' };
  if (hit.kind === 'plaza') return { kind: 'neighborhood', summary: summarize('plaza', PLAZA_LABEL, '광장', []) };
  const n = hit.neighborhood;
  const here = layout.buildings.filter((b) => n.companyIds.includes(b.companyId));
  return { kind: 'neighborhood', summary: summarize(n.id, n.label, COMPANY_DOMAIN_LABEL[n.domain], here) };
}
