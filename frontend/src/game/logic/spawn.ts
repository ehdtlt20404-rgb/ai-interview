import type { BuildingConfig } from '../config/buildings';
import { SPAWN_BELOW_DOOR } from '../config/world';
import { doorOf } from './geometry';

export interface SpawnPoint {
  x: number;
  y: number;
  /** 실제로 적용된 복귀 건물의 회사 id (없거나 잘못된 값이면 null) */
  from: string | null;
}

/** 스폰 계산에 필요한 레이아웃 부분: 건물 + 기본 스폰(광장) */
export interface SpawnLayout {
  buildings: readonly BuildingConfig[];
  spawn: { x: number; y: number };
}

/**
 * ?from= 복귀 위치. 값이 이 마을의 회사 id면 그 건물, 예전 주소처럼 규모(tier)면 그 규모의 첫 건물,
 * 둘 다 아니면(없음·잘못된 값·다른 지역 회사) 기본 스폰(광장). 건물이면 문 중심 48px 아래.
 */
export function getSpawnPoint(from: string | null | undefined, layout: SpawnLayout): SpawnPoint {
  const { buildings } = layout;
  const building = from
    ? (buildings.find((b) => b.companyId === from) ?? buildings.find((b) => b.tier === from))
    : undefined;
  if (!building) {
    return { x: layout.spawn.x, y: layout.spawn.y, from: null };
  }
  const door = doorOf(building);
  return { x: door.x, y: door.y + SPAWN_BELOW_DOOR, from: building.companyId };
}
