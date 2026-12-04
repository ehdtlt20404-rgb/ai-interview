/** 면접실 배치 수치 (캔버스 960×640) */
export const ROOM_WIDTH = 960;
export const ROOM_HEIGHT = 640;
/** 상단 40%는 벽 */
export const WALL_HEIGHT = Math.round(ROOM_HEIGHT * 0.4); // 256
/** 16×20 캐릭터 → 64×80 */
export const CHARACTER_SCALE = 4;
/** 면접관 1명당 책상 폭 */
export const DESK_PER_PERSON = 150;
/** 면접관은 벽-바닥 경계보다 아래에 앉힌다: 머리 위로 8줄 말풍선이 들어갈 자리 */
export const DESK_TOP = 318;
export const DESK_HEIGHT = 62;
export const INTERVIEWER_Y = 292;
/** 말풍선 위쪽 여백 */
export const BUBBLE_TOP_MARGIN = 4;
/** 말풍선 꼬리 + 머리와의 간격 */
export const BUBBLE_TAIL_GAP = 12;
export const PLAYER_X = ROOM_WIDTH / 2;
export const PLAYER_Y = 548;

export const BUBBLE_MAX_WIDTH = 380;
export const BUBBLE_MAX_LINES = 8;
export const TYPING_MS_PER_CHAR = 30;
export const PLAYER_BUBBLE_MS = 3000;

/** 면접관 i번째(0부터) x. 책상 가운데 정렬, 1명당 150px */
export function interviewerX(index: number, count: number): number {
  const deskLeft = ROOM_WIDTH / 2 - (count * DESK_PER_PERSON) / 2;
  return deskLeft + DESK_PER_PERSON / 2 + index * DESK_PER_PERSON;
}

/** 말풍선 x: 화자 가운데 정렬, 화면 밖으로 나가면 안쪽으로 */
export function bubbleX(speakerX: number, width: number, margin = 8): number {
  return Math.min(Math.max(speakerX - width / 2, margin), ROOM_WIDTH - width - margin);
}

/** 긴 질문 자르기: 최대 줄 수를 넘으면 마지막 줄 끝을 …로 */
/**
 * 머리 위 공간(headTop)에 들어가는 최대 줄 수. 기본 8줄, 공간이 모자라면 줄인다(최소 1줄).
 * chrome = 줄 외의 높이(여백·태그·전체 보기), lineHeight = 줄 간격 포함 한 줄 높이
 */
export function maxLinesFor(headTop: number, chrome: number, lineHeight: number): number {
  const room = headTop - BUBBLE_TAIL_GAP - BUBBLE_TOP_MARGIN - chrome;
  return Math.max(1, Math.min(BUBBLE_MAX_LINES, Math.floor(room / lineHeight)));
}

export function clampLines(lines: readonly string[], maxLines = BUBBLE_MAX_LINES): { lines: string[]; truncated: boolean } {
  if (lines.length <= maxLines) {
    return { lines: [...lines], truncated: false };
  }
  const kept = lines.slice(0, maxLines);
  const last = Array.from(kept[maxLines - 1] ?? '');
  kept[maxLines - 1] = `${last.slice(0, Math.max(0, last.length - 1)).join('').trimEnd()}…`;
  return { lines: kept, truncated: true };
}
