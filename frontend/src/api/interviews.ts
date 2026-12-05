import { request } from './client';
import type {
  Company,
  CreateInterviewRequest,
  CreateInterviewResponse,
  FinishResponse,
  InterviewDetail,
  Region,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
} from './types';

const enc = encodeURIComponent;

export const interviewApi = {
  create: (body: CreateInterviewRequest) => request<CreateInterviewResponse>('POST', '/api/interviews', body),
  answer: (id: string, body: SubmitAnswerRequest) =>
    request<SubmitAnswerResponse>('POST', `/api/interviews/${enc(id)}/answers`, body),
  finish: (id: string) => request<FinishResponse>('POST', `/api/interviews/${enc(id)}/finish`),
  /** 결과 화면·관리자 상세 공용 (공개 API) */
  detail: (id: string, signal?: AbortSignal) =>
    request<InterviewDetail>('GET', `/api/interviews/${enc(id)}`, undefined, signal),
};

export const regionApi = {
  list: (signal?: AbortSignal) => request<Region[]>('GET', '/api/regions', undefined, signal),
};

export const companyApi = {
  list: (signal?: AbortSignal) => request<Company[]>('GET', '/api/companies', undefined, signal),
  /** 한 지역 회사 (카탈로그 순서) */
  listByRegion: (regionId: string, signal?: AbortSignal) =>
    request<Company[]>('GET', `/api/companies?region=${enc(regionId)}`, undefined, signal),
  get: (id: string, signal?: AbortSignal) => request<Company>('GET', `/api/companies/${enc(id)}`, undefined, signal),
};
