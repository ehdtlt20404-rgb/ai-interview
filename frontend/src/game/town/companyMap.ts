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
