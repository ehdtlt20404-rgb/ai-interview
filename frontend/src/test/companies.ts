import { http, HttpResponse } from 'msw';

import regionsJson from '../../../src/main/resources/companies/regions.json?raw';

import {
  COMPANY_DOMAINS,
  COMPANY_DOMAIN_LABEL,
  COMPANY_TIERS,
  COMPANY_TIER_LABEL,
  type Company,
  type CompanyDomain,
  type Region,
} from '../api/types';

/**
 * 백엔드 회사 카탈로그(src/main/resources/companies/IT/{regionId}.json, regions.json)를 그대로 읽어 API 응답 모양으로 만든다.
 * 레이아웃·월드맵이 실제 카탈로그와 어긋나면 테스트가 바로 잡는다.
 */
type RawCompany = Omit<Company, 'domainLabel' | 'tierLabel'>;
interface RawRegion {
  id: string;
  name: string;
  description: string;
  specialty: CompanyDomain[];
  companyCount: number;
  mapSeed: number;
  pin: { x: number; y: number };
  center: { lon: number; lat: number };
}

const files = import.meta.glob<string>('../../../src/main/resources/companies/IT/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const rawRegions = JSON.parse(regionsJson) as RawRegion[];
const byRegionFile = new Map(
  Object.entries(files).map(([path, text]) => [path.replace(/^.*\/(.+)\.json$/, '$1'), JSON.parse(text) as RawCompany[]]),
);

/** 카탈로그 순서 (지역 순 → 파일 순서), 백엔드 GET /api/companies와 같다 */
export const COMPANIES: Company[] = rawRegions.flatMap((r) =>
  (byRegionFile.get(r.id) ?? []).map((c) => ({
    ...c,
    domainLabel: COMPANY_DOMAIN_LABEL[c.domain],
    tierLabel: COMPANY_TIER_LABEL[c.tier],
  })),
);

/** 백엔드 RegionResponse와 같은 계산 */
export const REGIONS: Region[] = rawRegions.map((r) => {
  const here = COMPANIES.filter((c) => c.regionId === r.id);
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    specialty: r.specialty,
    specialtyLabels: r.specialty.map((d) => COMPANY_DOMAIN_LABEL[d]),
    mapSeed: r.mapSeed,
    pin: r.pin,
    center: r.center,
    companyCount: here.length,
    tierCounts: COMPANY_TIERS.map((tier) => ({ tier, label: COMPANY_TIER_LABEL[tier], count: here.filter((c) => c.tier === tier).length })),
    domainCounts: COMPANY_DOMAINS.map((domain) => ({
      domain,
      label: COMPANY_DOMAIN_LABEL[domain],
      count: here.filter((c) => c.domain === domain).length,
    }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count),
  };
});

export function companyOf(id: string): Company {
  const c = COMPANIES.find((x) => x.id === id);
  if (!c) throw new Error(`no company ${id}`);
  return c;
}

export function regionOf(id: string): Region {
  const r = REGIONS.find((x) => x.id === id);
  if (!r) throw new Error(`no region ${id}`);
  return r;
}

export const companiesIn = (regionId: string): Company[] => COMPANIES.filter((c) => c.regionId === regionId);

/** GET /api/companies(?region=), /api/companies/{id}, /api/regions (MSW) */
export const companyHandlers = [
  http.get('*/api/companies', ({ request }) => {
    const region = new URL(request.url).searchParams.get('region');
    return HttpResponse.json(region ? companiesIn(region) : COMPANIES);
  }),
  http.get('*/api/companies/:id', ({ params }) => {
    const c = COMPANIES.find((x) => x.id === params.id);
    return c
      ? HttpResponse.json(c)
      : HttpResponse.json({ code: 'COMPANY_NOT_FOUND', message: '회사를 찾을 수 없습니다' }, { status: 404 });
  }),
  http.get('*/api/regions', () => HttpResponse.json(REGIONS)),
];
