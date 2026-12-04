import type { CompanyTier } from '../../api/types';
import { BUILDINGS, type BuildingConfig } from '../config/buildings';
import { DEFAULT_SPAWN, SPAWN_BELOW_DOOR } from '../config/world';
import { doorOf } from './geometry';

export interface SpawnPoint {
  x: number;
  y: number;
  /** 실제로 적용된 복귀 건물 (없거나 잘못된 값이면 null) */
  from: CompanyTier | null;
}

/** ?from={tier}이면 그 건물 문 중심 48px 아래, 아니면(없음·잘못된 값) 맵 하단 중앙 */
export function getSpawnPoint(
  fromTier: string | null | undefined,
  buildings: readonly BuildingConfig[] = BUILDINGS,
): SpawnPoint {
  const building = fromTier ? buildings.find((b) => b.tier === fromTier) : undefined;
  if (!building) {
    return { x: DEFAULT_SPAWN.x, y: DEFAULT_SPAWN.y, from: null };
  }
  const door = doorOf(building);
  return { x: door.x, y: door.y + SPAWN_BELOW_DOOR, from: building.tier };
}
