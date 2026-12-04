import { setupServer } from 'msw/node';

/** 테스트마다 server.use(...)로 필요한 API만 등록한다 (기본 핸들러 없음) */
export const server = setupServer();
