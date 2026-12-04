import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { toUserMessage } from '../api/errors';
import { interviewApi } from '../api/interviews';
import {
  CAREER_LABEL,
  COMPANY_TIERS,
  COMPANY_TIER_LABEL,
  INTERVIEW_STATUS_LABEL,
  type CompanyTier,
  type InterviewSummary,
  type PageResponse,
} from '../api/types';
import { WaitingDots } from '../components/WaitingDots';
import { formatDateTime } from '../lib/format';
import styles from './HistoryPage.module.css';
import page from './Page.module.css';

export const HISTORY_PAGE_SIZE = 20;

type PassFilter = 'true' | 'false' | '';

function parseTier(v: string | null): CompanyTier | null {
  return v && (COMPANY_TIERS as readonly string[]).includes(v) ? (v as CompanyTier) : null;
}

function parsePass(v: string | null): PassFilter {
  return v === 'true' || v === 'false' ? v : '';
}

function parsePage(v: string | null): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

interface LoadState {
  key: string;
  data: PageResponse<InterviewSummary> | null;
  error: unknown;
}

/** 면접 이력. 필터(tier, pass)와 페이지는 URL 쿼리스트링이 기준 (새로고침해도 유지) */
export function HistoryPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tier = parseTier(params.get('tier'));
  const pass = parsePass(params.get('pass'));
  const pageNo = parsePage(params.get('page'));
  const key = `${tier ?? ''}|${pass}|${pageNo}`;
  const [state, setState] = useState<LoadState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    interviewApi
      .list({ page: pageNo, size: HISTORY_PAGE_SIZE, tier, pass: pass === '' ? null : pass === 'true' }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ key, data, error: null });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ key, data: null, error });
        }
      });
    return () => controller.abort();
  }, [key, pageNo, tier, pass]);

  /** 필터를 바꾸면 첫 페이지로. 전체는 쿼리에서 뺀다 */
  const updateParams = (next: { tier?: CompanyTier | null; pass?: PassFilter; page?: number }) => {
    const q = new URLSearchParams(params);
    const nextTier = next.tier !== undefined ? next.tier : tier;
    const nextPass = next.pass !== undefined ? next.pass : pass;
    const nextPage = next.page ?? 0;
    for (const [k, v] of [
      ['tier', nextTier ?? ''],
      ['pass', nextPass],
      ['page', nextPage > 0 ? String(nextPage) : ''],
    ] as const) {
      if (v) {
        q.set(k, v);
      } else {
        q.delete(k);
      }
    }
    setParams(q);
  };

  const current = state?.key === key ? state : null;
  const filtered = tier !== null || pass !== '';
  const open = (id: string) => navigate(`/history/${encodeURIComponent(id)}`);

  let body;
  if (!current) {
    body = <WaitingDots message="이력을 불러오는 중입니다" />;
  } else if (current.error) {
    body = (
      <p role="alert" className={styles.error}>
        {toUserMessage(current.error)}
      </p>
    );
  } else if (current.data && current.data.totalElements === 0) {
    body = filtered ? (
      <p className={styles.empty}>조건에 맞는 면접이 없습니다.</p>
    ) : (
      <div className={styles.empty}>
        <p>아직 면접 기록이 없습니다</p>
        <Link to="/" className={styles.newButton}>
          새 면접
        </Link>
      </div>
    );
  } else if (current.data) {
    const data = current.data;
    body = (
      <>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>날짜</th>
              <th>회사</th>
              <th>규모</th>
              <th>경력</th>
              <th>총점</th>
              <th>결과</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody>
            {data.content.map((row) => (
              <tr key={row.id} className={styles.row} onClick={() => open(row.id)} data-testid={`history-row-${row.id}`}>
                <td>{formatDateTime(row.createdAt)}</td>
                <td>
                  <Link to={`/history/${encodeURIComponent(row.id)}`} onClick={(e) => e.stopPropagation()}>
                    {row.companyName ?? COMPANY_TIER_LABEL[row.companyTier]}
                  </Link>
                </td>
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
            <button type="button" disabled={pageNo === 0} onClick={() => updateParams({ page: pageNo - 1 })}>
              이전
            </button>
            <span>
              {pageNo + 1} / {data.totalPages}
            </span>
            <button
              type="button"
              disabled={pageNo + 1 >= data.totalPages}
              onClick={() => updateParams({ page: pageNo + 1 })}
            >
              다음
            </button>
          </nav>
        )}
      </>
    );
  }

  return (
    <main className={page.page}>
      <h1 className={page.title}>면접 이력</h1>
      <div className={styles.filters}>
        <label>
          회사 규모
          <select value={tier ?? ''} onChange={(e) => updateParams({ tier: parseTier(e.target.value) })}>
            <option value="">전체</option>
            {COMPANY_TIERS.map((t) => (
              <option key={t} value={t}>
                {COMPANY_TIER_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          결과
          <select value={pass} onChange={(e) => updateParams({ pass: parsePass(e.target.value) })}>
            <option value="">전체</option>
            <option value="true">합격</option>
            <option value="false">불합격</option>
          </select>
        </label>
      </div>
      {body}
    </main>
  );
}
