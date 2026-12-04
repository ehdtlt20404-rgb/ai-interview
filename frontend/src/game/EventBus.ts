import * as Phaser from 'phaser';

import type { CompanyTier } from '../api/types';
import type { DistrictKey } from './maps/districts';

/** React ↔ Phaser 이벤트. 마을 씬은 상태를 emit만 하고, React는 HUD를 그리며 pause만 보낸다 */
export const TOWN_EVENTS = {
  /** 문 앞에서 E/Space */
  interact: 'town:interact',
  /** 문 진입 반경 안 (들어올 때 + 화면 위치가 바뀔 때마다). 말풍선 위치 = 문 위 화면 좌표 */
  near: 'town:near',
  /** 문 진입 반경 밖으로 나감 */
  far: 'town:far',
  /** 다른 지구로 들어감 */
  district: 'town:district',
  /** 플레이어 위치 (미니맵, 약 10번/초) */
  position: 'town:position',
  /** React → 씬: 카드가 열리면 멈춤(키 입력·키 가로채기 끔) */
  pause: 'town:pause',
  /** 버스 정류장 앞 (들어올 때 + 화면 위치가 바뀔 때). 말풍선 위치 = 표지판 위 화면 좌표 */
  busNear: 'town:bus-near',
  /** 버스 정류장 앞에서 벗어남 */
  busFar: 'town:bus-far',
  /** 버스 정류장 앞에서 E/Space → 지역 선택(/world) */
  bus: 'town:bus',
} as const;

export interface BusNearPayload {
  screenX: number;
  screenY: number;
}

export interface InteractPayload {
  companyId: string;
  tier: CompanyTier;
}

export interface NearPayload {
  companyId: string;
  /** 캔버스 기준 화면 좌표 (문 칸 위쪽 가운데) */
  screenX: number;
  screenY: number;
}

export interface DistrictPayload {
  key: DistrictKey;
  title: string;
}

export interface PositionPayload {
  /** 월드 px */
  x: number;
  y: number;
}

export interface PausePayload {
  paused: boolean;
}

/** 앱 전체에서 하나만 쓰는 이벤트 버스 */
export const EventBus = new Phaser.Events.EventEmitter();
