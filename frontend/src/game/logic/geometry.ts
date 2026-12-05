import type { CompanyTier } from '../../api/types';
import type { BuildingConfig } from '../config/buildings';
import { TILE, type TileRect } from '../config/world';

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
  companyId: string;
  tier: CompanyTier;
}

/** 건물 전체 사각형(px) */
export function buildingRect(b: BuildingConfig): Rect {
  return { x: b.tileX * TILE, y: b.tileY * TILE, width: b.widthTiles * TILE, height: b.heightTiles * TILE };
}

/** 문 타일 좌표: 맨 아랫줄, 가로 가운데 (짝수 폭이면 가운데 오른쪽 칸 — 타일맵 칸에 맞춘다) */
export function doorTile(b: TileRect): { tileX: number; tileY: number } {
  return { tileX: b.tileX + Math.floor(b.widthTiles / 2), tileY: b.tileY + b.heightTiles - 1 };
}

/** 문 사각형(px): 문 타일 1칸 */
export function doorRect(b: BuildingConfig): Rect {
  const t = doorTile(b);
  return { x: t.tileX * TILE, y: t.tileY * TILE, width: TILE, height: TILE };
}

/** 문 중심점 (진입 반경 기준) */
export function doorOf(b: BuildingConfig): Door {
  const d = doorRect(b);
  return { companyId: b.companyId, tier: b.tier, x: d.x + d.width / 2, y: d.y + d.height / 2 };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
