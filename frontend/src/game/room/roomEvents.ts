import { EventBus } from '../EventBus';

export type ReactionKind = 'nod' | 'tilt' | 'idle' | 'memo';

/** 플레이어 말풍선·이름표의 화자 id */
export const PLAYER_SPEAKER_ID = 'player';

/**
 * 면접실 React ↔ Phaser 이벤트. React가 상태의 주인이고 Phaser는 표시만 한다.
 * ready, typing-done, open-history만 Phaser → React, 나머지는 React → Phaser.
 */
export interface RoomEventMap {
  /** 면접관 말풍선 (타이핑). tag: 질문 카테고리 또는 "꼬리질문", 인사·안내는 null */
  'room:say': { speakerId: string; text: string; tag: string | null };
  /** 머리 위 생각 중 점 애니메이션. label 예: "서류 검토 중", "음…" */
  'room:think': { speakerId: string; label?: string };
  'room:react': { speakerId: string; kind: ReactionKind };
  /** 플레이어 말풍선 (3초 표시) */
  'room:player-say': { text: string };
  'room:typing-done': { speakerId: string };
  /** 타이핑 즉시 완성 */
  'room:skip-typing': Record<string, never>;
  /** 씬 준비 + 페이드인 끝 */
  'room:ready': Record<string, never>;
  /** 말풍선 "[전체 보기]" → 대화기록 패널 열기 */
  'room:open-history': Record<string, never>;
}

export type RoomEventName = keyof RoomEventMap;

/** 타입이 지정된 EventBus 래퍼 */
export const roomBus = {
  emit<K extends RoomEventName>(event: K, payload: RoomEventMap[K]): void {
    EventBus.emit(event, payload);
  },
  on<K extends RoomEventName>(event: K, listener: (payload: RoomEventMap[K]) => void): void {
    EventBus.on(event, listener);
  },
  off<K extends RoomEventName>(event: K, listener: (payload: RoomEventMap[K]) => void): void {
    EventBus.off(event, listener);
  },
};

/** 레벨 → 반응 (L3·L4 끄덕임, L0·L1 갸웃, 그 외 없음) */
export function reactionForLevel(level: string | null | undefined): ReactionKind {
  if (level === 'L3' || level === 'L4') {
    return 'nod';
  }
  if (level === 'L0' || level === 'L1') {
    return 'tilt';
  }
  return 'idle';
}

/** 플레이어 말풍선용: 앞 60자 + … */
export function shortenForBubble(text: string, max = 60): string {
  const chars = Array.from(text.trim());
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('');
}
