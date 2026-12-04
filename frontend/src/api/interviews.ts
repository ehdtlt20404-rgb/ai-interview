import { request } from './client';
import type {
  CreateInterviewRequest,
  CreateInterviewResponse,
  FinishResponse,
  InterviewDetail,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
} from './types';

const enc = encodeURIComponent;

export const interviewApi = {
  create: (body: CreateInterviewRequest) => request<CreateInterviewResponse>('POST', '/api/interviews', body),
  answer: (id: string, body: SubmitAnswerRequest) =>
    request<SubmitAnswerResponse>('POST', `/api/interviews/${enc(id)}/answers`, body),
  finish: (id: string) => request<FinishResponse>('POST', `/api/interviews/${enc(id)}/finish`),
  detail: (id: string, signal?: AbortSignal) =>
    request<InterviewDetail>('GET', `/api/interviews/${enc(id)}`, undefined, signal),
};
