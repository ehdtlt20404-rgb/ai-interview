import * as Phaser from 'phaser';

import type { CompanyTier } from '../api/types';

/** React ↔ Phaser 이벤트 (게임 쪽은 emit만, React가 구독/해제) */
export const TOWN_EVENTS = {
  enterBuilding: 'enter-building',
} as const;

export interface EnterBuildingPayload {
  tier: CompanyTier;
}

/** 앱 전체에서 하나만 쓰는 이벤트 버스 */
export const EventBus = new Phaser.Events.EventEmitter();
