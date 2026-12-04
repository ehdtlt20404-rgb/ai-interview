import { request } from './client';
import type {
  Company,
  CompanyTier,
  CreateInterviewRequest,
  CreateInterviewResponse,
  FinishResponse,
  InterviewDetail,
  InterviewStats,
  InterviewSummary,
  LlmStats,
  PageResponse,
  Region,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
} from './types';

const enc = encodeURIComponent;

export interface ListParams {
  page?: number;
  size?: number;
  tier?: CompanyTier | null;
  pass?: boolean | null;
}

function listQuery({ page = 0, size = 20, tier, pass }: ListParams): string {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  if (tier) {
    q.set('tier', tier);
  }
  if (pass !== null && pass !== undefined) {
    q.set('pass', String(pass));
  }
  return q.toString();
}

export const interviewApi = {
  create: (body: CreateInterviewRequest) => request<CreateInterviewResponse>('POST', '/api/interviews', body),
  answer: (id: string, body: SubmitAnswerRequest) =>
    request<SubmitAnswerResponse>('POST', `/api/interviews/${enc(id)}/answers`, body),
  finish: (id: string) => request<FinishResponse>('POST', `/api/interviews/${enc(id)}/finish`),
  detail: (id: string, signal?: AbortSignal) =>
    request<InterviewDetail>('GET', `/api/interviews/${enc(id)}`, undefined, signal),
  list: (params: ListParams, signal?: AbortSignal) =>
    request<PageResponse<InterviewSummary>>('GET', `/api/interviews?${listQuery(params)}`, undefined, signal),
};

export const regionApi = {
  list: (signal?: AbortSignal) => request<Region[]>('GET', '/api/regions', undefined, signal),
};

export const statsApi = {
  interviews: (days: number, signal?: AbortSignal) =>
    request<InterviewStats>('GET', `/api/stats/interviews?days=${days}`, undefined, signal),
  llm: (days: number, signal?: AbortSignal) =>
    request<LlmStats>('GET', `/api/stats/llm?days=${days}`, undefined, signal),
};

export const companyApi = {
  list: (signal?: AbortSignal) => request<Company[]>('GET', '/api/companies', undefined, signal),
  /** 한 지역 회사 (카탈로그 순서) */
  listByRegion: (regionId: string, signal?: AbortSignal) =>
    request<Company[]>('GET', `/api/companies?region=${enc(regionId)}`, undefined, signal),
  get: (id: string, signal?: AbortSignal) => request<Company>('GET', `/api/companies/${enc(id)}`, undefined, signal),
};
