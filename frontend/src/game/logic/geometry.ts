import type { CompanyTier } from '../../api/types';
import type { BuildingConfig } from '../config/buildings';
import { TILE } from '../config/world';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Door extends Point {
  tier: CompanyTier;
}

/** 건물 전체 사각형(px) */
export function buildingRect(b: BuildingConfig): Rect {
  return { x: b.tileX * TILE, y: b.tileY * TILE, width: b.widthTiles * TILE, height: b.heightTiles * TILE };
}

/** 문 사각형(px): 건물 맨 아래 줄, 가로 가운데에 1타일 크기 */
export function doorRect(b: BuildingConfig): Rect {
  const rect = buildingRect(b);
  return { x: rect.x + rect.width / 2 - TILE / 2, y: rect.y + rect.height - TILE, width: TILE, height: TILE };
}

/** 문 중심점 (진입 반경 기준) */
export function doorOf(b: BuildingConfig): Door {
  const d = doorRect(b);
  return { tier: b.tier, x: d.x + d.width / 2, y: d.y + d.height / 2 };
}

/**
 * 충돌 사각형: 건물 본체에서 문 칸을 뺀 3조각 (문 왼쪽, 문 오른쪽, 문 위).
 * 플레이어가 문 칸 안으로 한 걸음 들어갈 수 있다.
 */
export function collisionRects(b: BuildingConfig): Rect[] {
  const r = buildingRect(b);
  const d = doorRect(b);
  return [
    { x: r.x, y: r.y, width: d.x - r.x, height: r.height },
    { x: d.x + d.width, y: r.y, width: r.x + r.width - (d.x + d.width), height: r.height },
    { x: d.x, y: r.y, width: d.width, height: d.y - r.y },
  ].filter((rect) => rect.width > 0 && rect.height > 0);
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
