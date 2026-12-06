import type { Company } from '../../api/types';
import type { BuildingConfig } from '../config/buildings';

/** 건물 표시 이름: 카탈로그에 있으면 회사명, 없으면(불러오기 실패·불일치) "준비 중" */
export const NOT_READY_LABEL = '준비 중';

export interface CompanyMatch {
  /** companyId → 회사 (카탈로그에 있는 건물만) */
  byId: Map<string, Company>;
  /** 레이아웃에는 있는데 카탈로그에 없는 companyId */
  missing: string[];
  /** 카탈로그와 tier가 다른 건물 */
  tierMismatch: string[];
}

/** 레이아웃 건물(companyId)과 /api/companies 목록을 id로 맞춘다 */
export function matchBuildingsToCompanies(
  buildings: readonly BuildingConfig[],
  companies: readonly Company[] | null,
): CompanyMatch {
  const catalog = new Map((companies ?? []).map((c) => [c.id, c]));
  const byId = new Map<string, Company>();
  const missing: string[] = [];
  const tierMismatch: string[] = [];
  for (const b of buildings) {
    const company = catalog.get(b.companyId);
    if (!company) {
      missing.push(b.companyId);
      continue;
    }
    if (company.tier !== b.tier) {
      tierMismatch.push(b.companyId);
    }
    byId.set(b.companyId, company);
  }
  return { byId, missing, tierMismatch };
}

/** 회사 건물 간판 (이름 + 규모). 일반 건물에는 간판이 없다 — "간판 없는 건물 = 들어갈 수 없는 건물" */
export interface BuildingSign {
  companyId: string;
  name: string;
  tier: BuildingConfig['tier'];
}

/** 회사 건물마다 간판 1개 (카탈로그에 없으면 "준비 중") */
export function buildingSigns(buildings: readonly BuildingConfig[], byId: ReadonlyMap<string, Company>): BuildingSign[] {
  return buildings.map((b) => ({ companyId: b.companyId, name: byId.get(b.companyId)?.name ?? NOT_READY_LABEL, tier: b.tier }));
}
