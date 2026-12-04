import type { BuildingConfig } from '../config/buildings';
import { DEFAULT_SPAWN, SPAWN_BELOW_DOOR } from '../config/world';
import { BUILDINGS } from '../maps/townLayout';
import { doorOf } from './geometry';

export interface SpawnPoint {
  x: number;
  y: number;
  /** 실제로 적용된 복귀 건물의 회사 id (없거나 잘못된 값이면 null) */
  from: string | null;
}

/**
 * ?from= 복귀 위치. 값이 회사 id면 그 건물, 예전 주소처럼 규모(tier)면 그 규모의 첫 건물,
 * 둘 다 아니면(없음·잘못된 값) 기본 스폰(광장). 건물이면 문 중심 48px 아래.
 */
export function getSpawnPoint(
  from: string | null | undefined,
  buildings: readonly BuildingConfig[] = BUILDINGS,
): SpawnPoint {
  const building = from
    ? (buildings.find((b) => b.companyId === from) ?? buildings.find((b) => b.tier === from))
    : undefined;
  if (!building) {
    return { x: DEFAULT_SPAWN.x, y: DEFAULT_SPAWN.y, from: null };
  }
  const door = doorOf(building);
  return { x: door.x, y: door.y + SPAWN_BELOW_DOOR, from: building.companyId };
}
