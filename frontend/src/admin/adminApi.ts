import { adminRequest } from '../api/client';
import type { CompanyDomain, CompanyTier, InterviewStats, InterviewSummary, LlmStats, PageResponse } from '../api/types';

/** GET /api/admin/me, 로그인 응답 */
export interface AdminMe {
  authenticated: boolean;
  username: string;
}

/** 관리자 면접 목록 필터 (모두 선택). from·to는 YYYY-MM-DD, 양끝 포함 */
export interface AdminListParams {
  page?: number;
  size?: number;
  tier?: CompanyTier | null;
  pass?: boolean | null;
  domain?: CompanyDomain | null;
  region?: string | null;
  companyId?: string | null;
  from?: string | null;
  to?: string | null;
}

export const ADMIN_PAGE_SIZE = 20;

export function adminListQuery({ page = 0, size = ADMIN_PAGE_SIZE, ...filters }: AdminListParams): string {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  for (const [k, v] of Object.entries(filters)) {
    if (v !== null && v !== undefined && v !== '') {
      q.set(k, String(v));
    }
  }
  return q.toString();
}

/** 관리자 API: 모두 adminRequest (세션 쿠키 + X-XSRF-TOKEN) */
export const adminApi = {
  me: (signal?: AbortSignal) => adminRequest<AdminMe>('GET', '/api/admin/me', undefined, signal),
  login: (username: string, password: string) =>
    adminRequest<AdminMe>('POST', '/api/admin/login', { username, password }),
  logout: () => adminRequest<void>('POST', '/api/admin/logout'),
  interviews: (params: AdminListParams, signal?: AbortSignal) =>
    adminRequest<PageResponse<InterviewSummary>>('GET', `/api/admin/interviews?${adminListQuery(params)}`, undefined, signal),
  statsInterviews: (days: number, signal?: AbortSignal) =>
    adminRequest<InterviewStats>('GET', `/api/admin/stats/interviews?days=${days}`, undefined, signal),
  statsLlm: (days: number, signal?: AbortSignal) =>
    adminRequest<LlmStats>('GET', `/api/admin/stats/llm?days=${days}`, undefined, signal),
};
