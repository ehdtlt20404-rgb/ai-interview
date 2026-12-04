import { http, HttpResponse } from 'msw';

import catalogJson from '../../../src/main/resources/companies/IT.json?raw';

import { COMPANY_DOMAIN_LABEL, COMPANY_TIER_LABEL, type Company } from '../api/types';

/**
 * 백엔드 회사 카탈로그(src/main/resources/companies/IT.json)를 그대로 읽어 API 응답 모양으로 만든다.
 * 레이아웃 companyId가 실제 카탈로그와 어긋나면 테스트가 바로 잡는다.
 */
type RawCompany = Omit<Company, 'domainLabel' | 'tierLabel'>;

const raw = JSON.parse(catalogJson) as RawCompany[];

export const COMPANIES: Company[] = raw.map((c) => ({
  ...c,
  domainLabel: COMPANY_DOMAIN_LABEL[c.domain],
  tierLabel: COMPANY_TIER_LABEL[c.tier],
}));

export function companyOf(id: string): Company {
  const c = COMPANIES.find((x) => x.id === id);
  if (!c) throw new Error(`no company ${id}`);
  return c;
}

/** GET /api/companies, /api/companies/{id} (MSW) */
export const companyHandlers = [
  http.get('*/api/companies', () => HttpResponse.json(COMPANIES)),
  http.get('*/api/companies/:id', ({ params }) => {
    const c = COMPANIES.find((x) => x.id === params.id);
    return c
      ? HttpResponse.json(c)
      : HttpResponse.json({ code: 'COMPANY_NOT_FOUND', message: '회사를 찾을 수 없습니다' }, { status: 404 });
  }),
];
