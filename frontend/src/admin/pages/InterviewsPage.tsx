import { Link, useNavigate, useSearchParams } from 'react-router';

import { toUserMessage } from '../../api/errors';
import {
  CAREER_LABEL,
  COMPANY_DOMAINS,
  COMPANY_DOMAIN_LABEL,
  COMPANY_TIERS,
  COMPANY_TIER_LABEL,
  INTERVIEW_STATUS_LABEL,
  type CompanyDomain,
  type InterviewSummary,
  type PageResponse,
} from '../../api/types';
import { useCompanies } from '../../hooks/useCompanies';
import { useRegions } from '../../hooks/useRegions';
import { formatDateTime } from '../../lib/format';
import { parseTier } from '../../lib/tier';
import styles from '../admin.module.css';
import { ADMIN_PAGE_SIZE, adminApi } from '../adminApi';
import { useAdminLoad } from '../adminContext';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FILTER_KEYS = ['tier', 'pass', 'region', 'domain', 'companyId', 'from', 'to'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function parsePass(v: string | null): 'true' | 'false' | '' {
  return v === 'true' || v === 'false' ? v : '';
}

function parseDomain(v: string | null): CompanyDomain | null {
  return (COMPANY_DOMAINS as readonly string[]).includes(v ?? '') ? (v as CompanyDomain) : null;
}

function parsePage(v: string | null): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

const parseDate = (v: string | null) => (v && DATE.test(v) ? v : '');

/** 면접 이력: 필터(규모·결과·지역·분야·회사·날짜)와 페이지는 URL 쿼리스트링이 기준 (새로고침해도 유지) */
export function InterviewsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const regions = useRegions();
  const companies = useCompanies();

  const filters = {
    tier: parseTier(params.get('tier')),
    pass: parsePass(params.get('pass')),
    region: params.get('region') ?? '',
    domain: parseDomain(params.get('domain')),
    companyId: params.get('companyId') ?? '',
    from: parseDate(params.get('from')),
    to: parseDate(params.get('to')),
  };
  const pageNo = parsePage(params.get('page'));
  const key = JSON.stringify({ ...filters, pageNo });
  const { data, error, loading } = useAdminLoad<PageResponse<InterviewSummary>>(key, (signal) =>
    adminApi.interviews(
      {
        page: pageNo,
        size: ADMIN_PAGE_SIZE,
        tier: filters.tier,
        pass: filters.pass === '' ? null : filters.pass === 'true',
        region: filters.region || null,
        domain: filters.domain,
        companyId: filters.companyId || null,
        from: filters.from || null,
        to: filters.to || null,
      },
      signal,
    ),
  );

  /** 필터를 바꾸면 첫 페이지로. 빈 값은 쿼리에서 뺀다. 지역·분야를 바꾸면 거기 없는 회사 필터는 푼다 */
  const update = (next: Partial<Record<FilterKey, string>> & { page?: number }) => {
    const q = new URLSearchParams(params);
    for (const k of FILTER_KEYS) {
      if (next[k] === undefined) continue;
      if (next[k]) q.set(k, next[k]);
      else q.delete(k);
    }
    if ((next.region !== undefined || next.domain !== undefined) && q.get('companyId')) {
      const c = companies.companies?.find((x) => x.id === q.get('companyId'));
      if (c && ((q.get('region') && c.regionId !== q.get('region')) || (q.get('domain') && c.domain !== q.get('domain')))) {
        q.delete('companyId');
      }
    }
    if (next.page && next.page > 0) q.set('page', String(next.page));
    else q.delete('page');
    setParams(q);
  };

  const regionName = (id: string | null | undefined) => regions.regions?.find((r) => r.id === id)?.name ?? '-';
  const companyOptions = (companies.companies ?? []).filter(
    (c) => (!filters.region || c.regionId === filters.region) && (!filters.domain || c.domain === filters.domain),
  );
  const filtered = FILTER_KEYS.some((k) => params.get(k));
  const open = (id: string) => navigate(`/admin/interviews/${encodeURIComponent(id)}`);

  let body;
  if (error) {
    body = (
      <p role="alert" className={styles.errorText}>
        {toUserMessage(error)}
      </p>
    );
  } else if (loading || !data) {
    body = <p className={styles.muted}>이력을 불러오는 중…</p>;
  } else if (data.totalElements === 0) {
    body = <p className={styles.muted}>{filtered ? '조건에 맞는 면접이 없습니다.' : '아직 면접 기록이 없습니다'}</p>;
  } else {
    body = (
      <>
        <p className={styles.muted}>총 {data.totalElements}건</p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>날짜</th>
              <th>회사</th>
              <th>지역</th>
              <th>분야</th>
              <th>규모</th>
              <th>경력</th>
              <th>총점</th>
              <th>결과</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody>
            {data.content.map((row) => (
              <tr key={row.id} className={styles.clickRow} onClick={() => open(row.id)} data-testid={`history-row-${row.id}`}>
                <td>{formatDateTime(row.createdAt)}</td>
                <td>
                  <Link to={`/admin/interviews/${encodeURIComponent(row.id)}`} onClick={(e) => e.stopPropagation()}>
                    {row.companyName ?? COMPANY_TIER_LABEL[row.companyTier]}
                  </Link>
                </td>
                <td>{row.regionId ? regionName(row.regionId) : '-'}</td>
                <td>{row.domain ? COMPANY_DOMAIN_LABEL[row.domain] : '-'}</td>
                <td>{COMPANY_TIER_LABEL[row.companyTier]}</td>
                <td>{CAREER_LABEL[row.career]}</td>
                <td>{row.total ?? '-'}</td>
                <td>
                  {row.pass === null ? (
                    '-'
                  ) : (
                    <span className={row.pass ? styles.pass : styles.fail}>{row.pass ? '합격' : '불합격'}</span>
                  )}
                </td>
                <td>{INTERVIEW_STATUS_LABEL[row.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.totalPages > 1 && (
          <nav className={styles.pager} aria-label="페이지">
            <button type="button" className={styles.ghostButton} disabled={pageNo === 0} onClick={() => update({ page: pageNo - 1 })}>
              이전
            </button>
            <span>
              {pageNo + 1} / {data.totalPages}
            </span>
            <button
              type="button"
              className={styles.ghostButton}
              disabled={pageNo + 1 >= data.totalPages}
              onClick={() => update({ page: pageNo + 1 })}
            >
              다음
            </button>
          </nav>
        )}
      </>
    );
  }

  return (
    <>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>면접 이력</h1>
      </div>
      <div className={styles.filters}>
        <label className={styles.inlineField}>
          회사 규모
          <select value={filters.tier ?? ''} onChange={(e) => update({ tier: parseTier(e.target.value) ?? '' })}>
            <option value="">전체</option>
            {COMPANY_TIERS.map((t) => (
              <option key={t} value={t}>
                {COMPANY_TIER_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.inlineField}>
          결과
          <select value={filters.pass} onChange={(e) => update({ pass: parsePass(e.target.value) })}>
            <option value="">전체</option>
            <option value="true">합격</option>
            <option value="false">불합격</option>
          </select>
        </label>
        <label className={styles.inlineField}>
          지역
          <select value={filters.region} onChange={(e) => update({ region: e.target.value })}>
            <option value="">전체</option>
            {(regions.regions ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.inlineField}>
          분야
          <select value={filters.domain ?? ''} onChange={(e) => update({ domain: parseDomain(e.target.value) ?? '' })}>
            <option value="">전체</option>
            {COMPANY_DOMAINS.map((d) => (
              <option key={d} value={d}>
                {COMPANY_DOMAIN_LABEL[d]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.inlineField}>
          회사
          <select value={filters.companyId} onChange={(e) => update({ companyId: e.target.value })}>
            <option value="">전체</option>
            {companyOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.inlineField}>
          시작일
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => update({ from: e.target.value })} />
        </label>
        <label className={styles.inlineField}>
          종료일
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => update({ to: e.target.value })} />
        </label>
        {filtered && (
          <button type="button" className={styles.ghostButton} onClick={() => setParams({})}>
            필터 초기화
          </button>
        )}
      </div>
      {body}
    </>
  );
}
