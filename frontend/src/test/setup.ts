import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

import { mockMatchMedia } from './matchMedia';
import { server } from './server';

// role 쿼리는 jsdom에서 느려서, 병렬 실행 부하 시 기본 1초를 넘길 수 있다
configure({ asyncUtilTimeout: 3000 });

// 실제 백엔드/LLM 호출 금지: 핸들러 없는 요청은 테스트 실패로 처리
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

beforeEach(() => {
  mockMatchMedia(true);
  window.localStorage.clear();
});
