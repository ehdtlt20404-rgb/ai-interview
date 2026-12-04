import type { CompanyTier } from '../../api/types';
import { distance, type Door, type Point } from './geometry';

export interface NearbyDoor {
  companyId: string;
  tier: CompanyTier;
  x: number;
  y: number;
  distance: number;
}

/** radius 안(경계 포함)에 있는 문 중 가장 가까운 것. 없으면 null */
export function findNearbyDoor(player: Point, doors: readonly Door[], radius: number): NearbyDoor | null {
  let best: NearbyDoor | null = null;
  for (const door of doors) {
    const d = distance(player, door);
    if (d <= radius && (best === null || d < best.distance)) {
      best = { companyId: door.companyId, tier: door.tier, x: door.x, y: door.y, distance: d };
    }
  }
  return best;
}
