import * as Phaser from 'phaser';

import type { CompanyTier } from '../api/types';
import type { DistrictKey } from './maps/districts';

/** React ↔ Phaser 이벤트 (게임 쪽은 emit만, React가 구독/해제) */
export const TOWN_EVENTS = {
  /** 문 앞에서 E/Space */
  interact: 'town:interact',
  /** 가까운 문이 바뀜 (멀어지면 companyId null) */
  near: 'town:near',
  /** 다른 지구로 들어감 */
  district: 'town:district',
} as const;

export interface InteractPayload {
  companyId: string;
  tier: CompanyTier;
}

export interface NearPayload {
  companyId: string | null;
}

export interface DistrictPayload {
  key: DistrictKey;
  title: string;
}

/** 앱 전체에서 하나만 쓰는 이벤트 버스 */
export const EventBus = new Phaser.Events.EventEmitter();
