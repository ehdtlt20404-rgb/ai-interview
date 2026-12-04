import { isApiError } from './client';

export const MESSAGES = {
  network: '서버에 연결할 수 없습니다',
  backendDown: '백엔드 서버에 연결할 수 없습니다 (localhost:8080 실행 확인)',
  llm: 'AI 응답 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요',
  rateLimited: '요청이 많습니다. 잠시 후 다시 시도해 주세요',
  notFound: '면접을 찾을 수 없습니다',
  unknown: '알 수 없는 오류가 발생했습니다',
} as const;

/** 화면에 보여 줄 에러 문구. 모든 화면은 이 함수 하나로 문구를 만든다 */
export function toUserMessage(error: unknown): string {
  if (!isApiError(error)) {
    return MESSAGES.unknown;
  }
  switch (error.kind) {
    case 'NETWORK':
      return MESSAGES.network;
    case 'BACKEND_DOWN':
      return MESSAGES.backendDown;
    case 'SERVER':
      break;
  }
  switch (error.code) {
    case 'LLM_API_ERROR':
    case 'LLM_PARSE_ERROR':
      return MESSAGES.llm;
    case 'LLM_RATE_LIMITED':
      return MESSAGES.rateLimited;
    case 'INTERVIEW_NOT_FOUND':
    case 'NOT_FOUND':
      return MESSAGES.notFound;
    default:
      return error.message;
  }
}

/** 연결 문제(네트워크·백엔드 다운)인지. 입력 유지 안내 등에 쓴다 */
export function isConnectionError(error: unknown): boolean {
  return isApiError(error) && (error.kind === 'NETWORK' || error.kind === 'BACKEND_DOWN');
}
