import { describe, expect, it } from 'vitest';

import { COMPANY_TIERS } from '../../api/types';
import { BUILDINGS } from '../config/buildings';
import { DEFAULT_SPAWN, MAP_TILES_H, MAP_TILES_W, TILE, VIEW_HEIGHT, VIEW_WIDTH } from '../config/world';
import { doorTile } from '../logic/geometry';
import { getSpawnPoint } from '../logic/spawn';
import { EMPTY, TOWN_LAYOUT, composeTown, isSidewalk, isWalkable, nextWaypoint, tilesBetween, type TownMap } from './townLayout';
import { DOOR_TILES } from './urbanTiles';

const map = composeTown(TOWN_LAYOUT);
const tileOf = (p: { x: number; y: number }) => ({ x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) });

/** 걸을 수 있는 칸으로만 BFS (상하좌우) */
function reachable(m: TownMap, from: { x: number; y: number }): boolean[][] {
  const seen = Array.from({ length: m.height }, () => new Array<boolean>(m.width).fill(false));
  const queue = [from];
  seen[from.y]![from.x] = true;
  while (queue.length > 0) {
    const { x, y } = queue.shift()!;
    for (const [nx, ny] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as const) {
      if (isWalkable(m, nx, ny) && !seen[ny]![nx]) {
        seen[ny]![nx] = true;
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return seen;
}

describe('townLayout', () => {
  it('layoutBuildingsDoNotOverlap', () => {
    const cells = new Map<string, string>();
    for (const b of BUILDINGS) {
      expect(b.tileX).toBeGreaterThanOrEqual(1);
      expect(b.tileY).toBeGreaterThanOrEqual(1);
      expect(b.tileX + b.widthTiles).toBeLessThanOrEqual(MAP_TILES_W - 1);
      expect(b.tileY + b.heightTiles).toBeLessThanOrEqual(MAP_TILES_H - 1);
      for (let y = b.tileY; y < b.tileY + b.heightTiles; y++) {
        for (let x = b.tileX; x < b.tileX + b.widthTiles; x++) {
          expect(cells.get(`${x},${y}`), `${b.tier} overlaps at ${x},${y}`).toBeUndefined();
          cells.set(`${x},${y}`, b.tier);
          // 건물은 도로·소품과도 겹치지 않는다
          expect(TOWN_LAYOUT.roads.some((r) => x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles)).toBe(false);
        }
      }
    }
    for (const p of TOWN_LAYOUT.props) {
      p.tiles.forEach((_, i) => {
        const y = p.y - (p.tiles.length - 1 - i);
        expect(cells.has(`${p.x},${y}`), `${p.name} on building at ${p.x},${y}`).toBe(false);
      });
    }
  });

  it('everyTierHasBuildingAndDoor', () => {
    for (const tier of COMPANY_TIERS) {
      const b = BUILDINGS.find((x) => x.tier === tier);
      expect(b, tier).toBeDefined();
      const d = doorTile(b!);
      // 문은 맨 아랫줄, objects에 문 타일(충돌 없음), 문 앞 칸은 걸을 수 있다
      expect(d.tileY).toBe(b!.tileY + b!.heightTiles - 1);
      expect(DOOR_TILES).toContain(map.layers.objects[d.tileY]![d.tileX]);
      expect(map.collideIndices).not.toContain(map.layers.objects[d.tileY]![d.tileX]);
      expect(isWalkable(map, d.tileX, d.tileY + 1)).toBe(true);
      // 건물의 나머지 칸: 맨 윗줄은 above(뒤로 지나가면 가림), 그 아래는 충돌
      for (let y = b!.tileY; y < b!.tileY + b!.heightTiles; y++) {
        for (let x = b!.tileX; x < b!.tileX + b!.widthTiles; x++) {
          if (y === b!.tileY) {
            expect(map.layers.above[y]![x]).not.toBe(EMPTY);
          } else if (x !== d.tileX || y !== d.tileY) {
            expect(map.collideIndices, `${tier} ${x},${y}`).toContain(map.layers.objects[y]![x]);
          }
        }
      }
    }
  });

  it('spawnTileIsWalkable', () => {
    expect(isWalkable(map, tileOf(DEFAULT_SPAWN).x, tileOf(DEFAULT_SPAWN).y)).toBe(true);
    for (const b of BUILDINGS) {
      const spawn = getSpawnPoint(b.tier);
      expect(isWalkable(map, tileOf(spawn).x, tileOf(spawn).y), b.tier).toBe(true);
    }
  });

  it('everyDoorIsReachableFromSpawn', () => {
    const seen = reachable(map, tileOf(DEFAULT_SPAWN));
    for (const b of BUILDINGS) {
      const d = doorTile(b);
      expect(seen[d.tileY]![d.tileX], `${b.tier} door`).toBe(true);
    }
  });

  it('npcWaypointsAreOnSidewalk', () => {
    expect(TOWN_LAYOUT.npcRoutes.length).toBeGreaterThanOrEqual(4);
    expect(TOWN_LAYOUT.npcRoutes.length).toBeLessThanOrEqual(6);
    for (const route of TOWN_LAYOUT.npcRoutes) {
      const pairs = route.points.map((p, i) => [p, route.points[(i + 1) % route.points.length]!] as const);
      for (const [a, b] of route.closed ? pairs : pairs.slice(0, -1)) {
        // 이웃 웨이포인트는 직선(같은 행·열)이고, 그 사이 모든 칸이 비어 있는 인도
        expect(a[0] === b[0] || a[1] === b[1], `${a} → ${b}`).toBe(true);
        for (const [x, y] of tilesBetween(a, b)) {
          expect(isSidewalk(map, x, y), `ground ${x},${y}`).toBe(true);
          expect(map.layers.objects[y]![x], `object ${x},${y}`).toBe(EMPTY);
        }
      }
    }
  });

  it('npcPicksNeighborWaypointWithoutTurningBack', () => {
    const loop = { points: [[0, 0], [5, 0], [5, 5], [0, 5]] as const, closed: true };
    expect(nextWaypoint(loop, 0, 3, 0)).toBe(1);
    expect(nextWaypoint(loop, 3, 2, 0.99)).toBe(0); // 닫힌 경로는 끝 → 처음
    const line = { points: [[0, 0], [5, 0], [9, 0]] as const, closed: false };
    expect(nextWaypoint(line, 2, 1, 0.5)).toBe(1); // 막다른 곳에서만 되돌아간다
    expect(nextWaypoint(line, 1, 0, 0.5)).toBe(2);
  });

  it('everyScreenShowsAtLeastEightProps', () => {
    const viewW = VIEW_WIDTH / TILE; // 20
    const viewH = Math.floor(VIEW_HEIGHT / TILE); // 13
    // 화면이 놓일 수 있는 위치를 2칸 간격으로 훑는다
    for (let top = 0; top <= MAP_TILES_H - viewH; top += 2) {
      for (let left = 0; left <= MAP_TILES_W - viewW; left += 2) {
        const visible = TOWN_LAYOUT.props.filter(
          (p) => p.x >= left && p.x < left + viewW && p.y >= top && p.y < top + viewH,
        ).length;
        expect(visible, `view at ${left},${top}`).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('collisionUsesIndexListWithoutDoors', () => {
    expect(map.collideIndices.length).toBeGreaterThan(0);
    for (const door of DOOR_TILES) {
      expect(map.collideIndices).not.toContain(door);
    }
    // 울타리로 둘러싸여 맵 밖으로 못 나간다
    for (let x = 0; x < map.width; x++) {
      expect(isWalkable(map, x, 0)).toBe(false);
      expect(isWalkable(map, x, map.height - 1)).toBe(false);
    }
  });
});
