import type { ErrorCode, ErrorResponse } from './types';

/**
 * 에러 종류
 * - NETWORK: fetch 자체 실패 (오프라인, 개발 서버 꺼짐)
 * - BACKEND_DOWN: 502/503/504인데 본문이 ErrorResponse가 아님 (Vite 프록시가 localhost:8080에 연결 못 함)
 * - SERVER: 백엔드가 응답한 에러 (ErrorResponse 또는 그 외 HTTP 에러)
 */
export type ApiErrorKind = 'NETWORK' | 'BACKEND_DOWN' | 'SERVER';

/** API 에러. 화면 문구는 직접 쓰지 말고 toUserMessage(error)로 만든다 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly kind: ApiErrorKind;

  constructor(status: number, code: ErrorCode, message: string, kind: ApiErrorKind = 'SERVER') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.kind = kind;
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

/** 백엔드가 아니라 중간(프록시·게이트웨이)이 낸 것으로 보는 상태 코드 */
const GATEWAY_STATUSES = new Set([502, 503, 504]);

/** 에러 응답을 ApiError로. 순서: ErrorResponse → 게이트웨이 상태(백엔드 다운) → 그 외 */
export function toApiError(status: number, body: unknown): ApiError {
  if (isErrorResponse(body)) {
    return new ApiError(status, body.code as ErrorCode, body.message, 'SERVER');
  }
  if (GATEWAY_STATUSES.has(status)) {
    return new ApiError(status, 'BACKEND_DOWN', `백엔드 응답 없음 (HTTP ${status})`, 'BACKEND_DOWN');
  }
  return new ApiError(status, 'UNKNOWN_ERROR', `요청에 실패했습니다 (HTTP ${status})`, 'SERVER');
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
      headers:
        body === undefined
          ? { Accept: 'application/json' }
          : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    // 화면 이탈 등으로 취소한 요청은 호출한 쪽이 무시한다
    if (signal?.aborted) {
      throw e;
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'fetch 실패', 'NETWORK');
  }

  const text = await res.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      // HTML 에러 페이지 등
      parsed = undefined;
    }
  }

  if (!res.ok) {
    throw toApiError(res.status, parsed);
  }
  return parsed as T;
}
