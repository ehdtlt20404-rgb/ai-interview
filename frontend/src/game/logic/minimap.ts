import { COMPANY_TIERS, type CompanyTier } from '../../api/types';
import { TIER_SHORT } from '../config/buildings';
import { MAP_HEIGHT, MAP_WIDTH, TILE } from '../config/world';
import { districtTitle, findDistrictAt, type District } from '../maps/districts';
import { BUILDINGS, type PlacedBuilding } from '../maps/townLayout';

export interface MinimapSize {
  width: number;
  height: number;
}

/** 미니맵 위 픽셀(왼쪽 위 기준) → 월드 px. 미니맵 밖은 맵 가장자리로 붙인다 */
export function minimapToWorld(px: number, py: number, size: MinimapSize): { x: number; y: number } {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max - 1);
  return {
    x: clamp((px / size.width) * MAP_WIDTH, MAP_WIDTH),
    y: clamp((py / size.height) * MAP_HEIGHT, MAP_HEIGHT),
  };
}

export interface DistrictSummary {
  key: District['key'];
  title: string;
  /** 분야: 분야 지구는 분야명, 나머지는 거리·광장 이름 */
  field: string;
  /** 규모별 회사 수 (있는 규모만, 작은 회사부터) */
  counts: Array<{ tier: CompanyTier; label: string; n: number }>;
  total: number;
  /** "중소 1 · 중견 1 · 대기업 1" (회사가 없으면 "회사 없음") */
  countText: string;
}

export function districtSummary(district: District): DistrictSummary {
  const here = BUILDINGS.filter((b) => b.district === district.key);
  const counts = COMPANY_TIERS.map((tier) => ({ tier, label: TIER_SHORT[tier], n: here.filter((b) => b.tier === tier).length })).filter(
    (c) => c.n > 0,
  );
  const field = district.key === 'PLAZA' ? '광장' : district.key === 'STARTUP_SI' ? '스타트업·SI' : district.label;
  return {
    key: district.key,
    title: districtTitle(district),
    field,
    counts,
    total: here.length,
    countText: counts.length > 0 ? counts.map((c) => `${c.label} ${c.n}`).join(' · ') : '회사 없음',
  };
}

export type MinimapHover =
  | { kind: 'building'; building: PlacedBuilding }
  | { kind: 'district'; summary: DistrictSummary }
  | { kind: 'road' };

/** 미니맵 위 마우스 자리 → 건물 / 지구 / 대로 (구역 판정은 findDistrictAt) */
export function minimapHoverAt(px: number, py: number, size: MinimapSize): MinimapHover {
  const world = minimapToWorld(px, py, size);
  const tx = Math.floor(world.x / TILE);
  const ty = Math.floor(world.y / TILE);
  const building = BUILDINGS.find(
    (b) => tx >= b.tileX && tx < b.tileX + b.widthTiles && ty >= b.tileY && ty < b.tileY + b.heightTiles,
  );
  if (building) return { kind: 'building', building };
  const district = findDistrictAt(world.x, world.y);
  return district ? { kind: 'district', summary: districtSummary(district) } : { kind: 'road' };
}
