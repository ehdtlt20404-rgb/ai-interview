import type { TileRect } from '../../config/world';
import type { TownLayout } from '../townLayout';
import { mulberry32 } from './random';

/** 화면 크기 (타일) — 밀도 기준 */
export const VIEW_TILES = { w: 20, h: 12 } as const;
export const DENSITY_MIN_BUILDINGS = 4;

const overlaps = (a: TileRect, b: TileRect) =>
  a.tileX < b.tileX + b.widthTiles && b.tileX < a.tileX + a.widthTiles && a.tileY < b.tileY + b.heightTiles && b.tileY < a.tileY + a.heightTiles;

/** 거리 칸: 도로 + 도로에 맞닿은 인도(블록 둘레). 숲·물만 보이는 바깥 둘레는 거리가 아니다 */
export function streetCells(layout: Pick<TownLayout, 'roads' | 'blocks' | 'terrain'>): Array<readonly [number, number]> {
  const road = new Set<string>();
  for (const r of layout.roads) {
    for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) road.add(`${x},${y}`);
  }
  const cells = new Map<string, readonly [number, number]>();
  const add = (x: number, y: number, needRoad: boolean) => {
    if (layout.terrain[y]?.[x] !== '.') return;
    if (needRoad && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => road.has(`${x + dx!},${y + dy!}`))) return;
    cells.set(`${x},${y}`, [x, y]);
  };
  for (const key of road) {
    const [x, y] = key.split(',').map(Number);
    add(x!, y!, false);
  }
  for (const b of layout.blocks) {
    for (let x = b.tileX; x < b.tileX + b.widthTiles; x++) {
      add(x, b.tileY, true);
      add(x, b.tileY + b.heightTiles - 1, true);
    }
    for (let y = b.tileY; y < b.tileY + b.heightTiles; y++) {
      add(b.tileX, y, true);
      add(b.tileX + b.widthTiles - 1, y, true);
    }
  }
  return [...cells.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

/** 화면의 이 비율 이상이 숲·물·언덕이면 도심 거리가 아니라 외곽 → 밀도 표본에서 뺀다 */
const OUTSKIRT_TERRAIN = 0.25;

function terrainShare(layout: Pick<TownLayout, 'terrain'>, x: number, y: number): number {
  let n = 0;
  for (let yy = y - VIEW_TILES.h / 2; yy < y + VIEW_TILES.h / 2; yy++) {
    for (let xx = x - VIEW_TILES.w / 2; xx < x + VIEW_TILES.w / 2; xx++) if ((layout.terrain[yy]?.[xx] ?? '~') !== '.') n++;
  }
  return n / (VIEW_TILES.w * VIEW_TILES.h);
}

export interface DensityReport {
  samples: number;
  /** 화면 안 채운 필지(건물 + 공원·주차장·작은 광장)가 DENSITY_MIN_BUILDINGS개 이상인 표본 비율 */
  ratio: number;
}

/**
 * 밀도: 도로·인도 위 아무 지점(시드 고정 표본)에서 화면(20×12칸) 안에 채운 필지가 4개 이상인 비율.
 * 5-1i부터 일반 건물이 25% 이하라 공원·주차장·작은 광장도 화면을 채우는 것으로 센다.
 * 표본은 도심 거리만 (화면의 1/4 이상이 숲·물인 외곽 길은 뺀다)
 */
export function buildingDensity(
  layout: Pick<TownLayout, 'roads' | 'blocks' | 'terrain' | 'buildings' | 'fillers' | 'lots'>,
  samples = 200,
  seed = 1,
): DensityReport {
  const cells = streetCells(layout).filter(([x, y]) => terrainShare(layout, x, y) < OUTSKIRT_TERRAIN);
  const rand = mulberry32(seed);
  const open = layout.lots.filter((l) => l.kind === 'park' || l.kind === 'parking' || l.kind === 'square').map((l) => l.rect);
  const rects: TileRect[] = [...layout.buildings, ...layout.fillers, ...open];
  let ok = 0;
  for (let i = 0; i < samples; i++) {
    const [x, y] = cells[Math.floor(rand() * cells.length)]!;
    const view = { tileX: x - VIEW_TILES.w / 2, tileY: y - VIEW_TILES.h / 2, widthTiles: VIEW_TILES.w, heightTiles: VIEW_TILES.h };
    if (rects.filter((r) => overlaps(r, view)).length >= DENSITY_MIN_BUILDINGS) ok++;
  }
  return { samples, ratio: ok / samples };
}
