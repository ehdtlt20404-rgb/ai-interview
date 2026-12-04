import type { ErrorCode, ErrorResponse } from './types';

/** API 에러. 백엔드 {code, message}를 그대로 담고, 네트워크 오류는 status 0 / NETWORK_ERROR */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;

  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

function isErrorResponse(body: unknown): body is ErrorResponse {
  return (
    typeof body === 'object' &&
    body !== null &&
    typeof (body as ErrorResponse).code === 'string' &&
    typeof (body as ErrorResponse).message === 'string'
  );
}

/** 상대 경로를 현재 origin 기준 절대 URL로 (브라우저·테스트(jsdom + Node fetch) 모두 동작) */
function toUrl(path: string): string {
  return new URL(path, window.location.origin).toString();
}

export async function request<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(toUrl(path), {
      method,
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    // 화면 이탈 등으로 취소한 요청은 호출한 쪽이 무시한다
    if (signal?.aborted) {
      throw e;
    }
    throw new ApiError(0, 'NETWORK_ERROR', '서버에 연결할 수 없습니다. 네트워크를 확인해 주세요');
  }

  const text = await res.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
  }

  if (!res.ok) {
    if (isErrorResponse(parsed)) {
      throw new ApiError(res.status, parsed.code as ErrorCode, parsed.message);
    }
    throw new ApiError(res.status, 'UNKNOWN_ERROR', `요청에 실패했습니다 (HTTP ${res.status})`);
  }
  return parsed as T;
}
