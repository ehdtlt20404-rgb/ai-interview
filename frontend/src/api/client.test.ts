import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../test/server';
import { ApiError, adminRequest, readCookie, request } from './client';
import { MESSAGES, isConnectionError, toUserMessage } from './errors';

const URL_PATTERN = '*/api/probe';

/** 요청을 보내고 던진 에러를 돌려준다 */
async function errorOf(response: () => Response): Promise<ApiError> {
  server.use(http.get(URL_PATTERN, response));
  try {
    await request('GET', '/api/probe');
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    return e as ApiError;
  }
  throw new Error('request did not fail');
}

const VITE_PROXY_HTML = '<!doctype html><html><body><h1>502 Bad Gateway</h1></body></html>';

describe('api client error mapping', () => {
  it('mapsHtml502ToBackendDownMessage', async () => {
    const e = await errorOf(() => new HttpResponse(VITE_PROXY_HTML, { status: 502, headers: { 'Content-Type': 'text/html' } }));

    expect(e.kind).toBe('BACKEND_DOWN');
    expect(e.code).toBe('BACKEND_DOWN');
    expect(toUserMessage(e)).toBe('백엔드 서버에 연결할 수 없습니다 (localhost:8080 실행 확인)');
    expect(isConnectionError(e)).toBe(true);

    // Vite 프록시가 빈 본문으로 주는 경우, 503·504도 같은 분류
    for (const status of [502, 503, 504]) {
      const empty = await errorOf(() => new HttpResponse(null, { status }));
      expect(empty.kind).toBe('BACKEND_DOWN');
    }
  });

  it('mapsLlmApiErrorToAiMessage', async () => {
    // 같은 502라도 ErrorResponse JSON이면 백엔드가 응답한 LLM 오류
    const api = await errorOf(() =>
      HttpResponse.json({ code: 'LLM_API_ERROR', message: 'AI 서비스 호출에 실패했습니다' }, { status: 502 }),
    );
    expect(api.kind).toBe('SERVER');
    expect(api.code).toBe('LLM_API_ERROR');
    expect(toUserMessage(api)).toBe('AI 응답 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요');

    const parse = await errorOf(() => HttpResponse.json({ code: 'LLM_PARSE_ERROR', message: 'x' }, { status: 502 }));
    expect(toUserMessage(parse)).toBe(MESSAGES.llm);
    expect(isConnectionError(parse)).toBe(false);
  });

  it('mapsNetworkFailureToConnectMessage', async () => {
    const e = await errorOf(() => HttpResponse.error());

    expect(e.kind).toBe('NETWORK');
    expect(e.status).toBe(0);
    expect(toUserMessage(e)).toBe('서버에 연결할 수 없습니다');
    expect(isConnectionError(e)).toBe(true);
  });

  it('mapsRateLimitedAndNotFoundAndOtherServerErrors', async () => {
    const rate = await errorOf(() => HttpResponse.json({ code: 'LLM_RATE_LIMITED', message: 'x' }, { status: 503 }));
    expect(rate.kind).toBe('SERVER'); // 503이어도 ErrorResponse면 백엔드 응답
    expect(toUserMessage(rate)).toBe('요청이 많습니다. 잠시 후 다시 시도해 주세요');

    for (const code of ['INTERVIEW_NOT_FOUND', 'NOT_FOUND']) {
      const nf = await errorOf(() => HttpResponse.json({ code, message: '원문' }, { status: 404 }));
      expect(toUserMessage(nf)).toBe('면접을 찾을 수 없습니다');
    }

    const conflict = await errorOf(() =>
      HttpResponse.json({ code: 'INTERVIEW_INCOMPLETE', message: '답변하지 않은 질문이 있습니다' }, { status: 409 }),
    );
    expect(toUserMessage(conflict)).toBe('답변하지 않은 질문이 있습니다');

    // 게이트웨이 상태가 아닌 HTML 에러는 서버 오류로 (백엔드 다운으로 오인하지 않음)
    const html500 = await errorOf(() => new HttpResponse('<html>err</html>', { status: 500 }));
    expect(html500.kind).toBe('SERVER');
    expect(toUserMessage(html500)).toBe('요청에 실패했습니다 (HTTP 500)');
  });

  it('nonApiError_mapsToUnknownMessage', () => {
    expect(toUserMessage(new Error('boom'))).toBe('알 수 없는 오류가 발생했습니다');
  });
});

describe('admin requests (CSRF)', () => {
  const clearCookie = () => {
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  };

  it('adminRequestsSendXsrfHeader', async () => {
    clearCookie();
    document.cookie = 'XSRF-TOKEN=token-abc; path=/';
    const seen: Array<string | null> = [];
    server.use(
      http.post('*/api/admin/logout', ({ request }) => {
        seen.push(request.headers.get('X-XSRF-TOKEN'));
        return new HttpResponse(null, { status: 204 });
      }),
      http.get('*/api/admin/interviews', ({ request }) => {
        seen.push(request.headers.get('X-XSRF-TOKEN'));
        return HttpResponse.json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
      }),
    );
    await adminRequest('POST', '/api/admin/logout');
    await adminRequest('GET', '/api/admin/interviews?page=0&size=20');
    expect(seen).toEqual(['token-abc', 'token-abc']);

    // 공개 API 요청(request)에는 CSRF 헤더를 붙이지 않는다
    const publicSeen: Array<string | null> = [];
    server.use(
      http.post('*/api/interviews/x/finish', ({ request }) => {
        publicSeen.push(request.headers.get('X-XSRF-TOKEN'));
        return HttpResponse.json({});
      }),
    );
    await request('POST', '/api/interviews/x/finish');
    expect(publicSeen).toEqual([null]);
    clearCookie();
  });

  it('adminPostFetchesXsrfCookieFirstAndRetriesOnceOnForbidden', async () => {
    clearCookie();
    const order: string[] = [];
    let meCalls = 0;
    server.use(
      // 서버처럼: /me가 401과 함께 새 토큰 쿠키를 준다 (jsdom에서는 쿠키를 직접 심는다)
      http.get('*/api/admin/me', () => {
        meCalls++;
        document.cookie = `XSRF-TOKEN=fresh-${meCalls}; path=/`;
        order.push(`me${meCalls}`);
        return HttpResponse.json({ code: 'UNAUTHORIZED', message: '로그인이 필요합니다' }, { status: 401 });
      }),
      http.post('*/api/admin/login', ({ request }) => {
        const token = request.headers.get('X-XSRF-TOKEN');
        order.push(`login:${token}`);
        // 첫 토큰은 만료된 것으로 보고 403 → 새 쿠키로 한 번 더
        return token === 'fresh-1'
          ? HttpResponse.json({ code: 'FORBIDDEN', message: '요청이 거부되었습니다' }, { status: 403 })
          : HttpResponse.json({ authenticated: true, username: 'admin' });
      }),
    );
    await expect(adminRequest('POST', '/api/admin/login', { username: 'a', password: 'b' })).resolves.toEqual({
      authenticated: true,
      username: 'admin',
    });
    expect(order).toEqual(['me1', 'login:fresh-1', 'me2', 'login:fresh-2']);
    clearCookie();
  });

  it('readCookieDecodesValue', () => {
    document.cookie = 'other=1; path=/';
    document.cookie = 'XSRF-TOKEN=a%3Db; path=/';
    expect(readCookie('XSRF-TOKEN')).toBe('a=b');
    expect(readCookie('missing')).toBeNull();
    clearCookie();
  });
});
