/**
 * 답변 gap 표시용. 백엔드는 이제 사용자 문구를 저장하지만,
 * 이전 데이터에는 "서버 필터: TOO_SHORT" 같은 코드가 남아 있어 같은 문구로 바꿔 보여 준다 (DB는 그대로).
 * 문구는 백엔드 InterviewService.SkipReason.userMessage와 같다.
 */
export const LEGACY_FILTER_PREFIX = '서버 필터: ';

export const SERVER_FILTER_MESSAGE: Record<string, string> = {
  IS_FOLLOW: '꼬리질문 답변은 원래 질문과 함께 평가합니다',
  TOO_SHORT: '답변이 너무 짧아 평가할 내용이 없습니다',
  EVASIVE: '구체적인 답변 없이 모른다고 답해 평가할 내용이 없습니다',
};

export const UNKNOWN_FILTER_MESSAGE = '답변을 평가할 수 없습니다';

export function displayGap(gap: string): string {
  if (!gap.startsWith(LEGACY_FILTER_PREFIX)) {
    return gap;
  }
  const code = gap.slice(LEGACY_FILTER_PREFIX.length).trim();
  return SERVER_FILTER_MESSAGE[code] ?? UNKNOWN_FILTER_MESSAGE;
}
