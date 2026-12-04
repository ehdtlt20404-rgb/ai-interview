import { describe, expect, it } from 'vitest';

import { BUILDINGS } from '../config/buildings';
import { DEFAULT_SPAWN, DOOR_RADIUS, MAP_HEIGHT, MAP_WIDTH, PLAYER_SIZE, SPAWN_BELOW_DOOR, TILE } from '../config/world';
import { findNearbyDoor } from './doors';
import { buildingRect, collisionRects, doorOf, doorRect, type Door, type Rect } from './geometry';
import { facingFrom, normalizeVelocity } from './movement';
import { getSpawnPoint } from './spawn';

const DOORS: Door[] = [
  { tier: 'SME', x: 100, y: 100 },
  { tier: 'MID', x: 300, y: 100 },
];

const inside = (p: { x: number; y: number }, r: Rect) =>
  p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;

describe('findNearbyDoor', () => {
  it('findsDoorWithinRadius', () => {
    expect(findNearbyDoor({ x: 100, y: 130 }, DOORS, 40)).toEqual({ tier: 'SME', x: 100, y: 100, distance: 30 });
    // 경계(정확히 40)도 포함
    expect(findNearbyDoor({ x: 100, y: 140 }, DOORS, 40)?.tier).toBe('SME');
    // 둘 다 반경 안이면 가까운 쪽
    expect(findNearbyDoor({ x: 210, y: 100 }, DOORS, 200)?.tier).toBe('MID');
  });

  it('returnsNullWhenNoDoorNearby', () => {
    expect(findNearbyDoor({ x: 100, y: 140.5 }, DOORS, 40)).toBeNull();
    expect(findNearbyDoor({ x: 200, y: 100 }, DOORS, 40)).toBeNull();
    expect(findNearbyDoor({ x: 0, y: 0 }, [], 40)).toBeNull();
  });
});

describe('normalizeVelocity', () => {
  it('normalizesDiagonalVelocity', () => {
    const { vx, vy } = normalizeVelocity(1, -1, 160);
    expect(Math.hypot(vx, vy)).toBeCloseTo(160);
    expect(vx).toBeCloseTo(160 / Math.SQRT2);
    expect(vy).toBeCloseTo(-160 / Math.SQRT2);
  });

  it('keepsAxisSpeedAndStopsOnNoInput', () => {
    expect(normalizeVelocity(-1, 0, 160)).toEqual({ vx: -160, vy: 0 });
    expect(normalizeVelocity(0, 1, 160)).toEqual({ vx: 0, vy: 160 });
    expect(normalizeVelocity(0, 0, 160)).toEqual({ vx: 0, vy: 0 });
  });
});

describe('facingFrom', () => {
  it('picksFourDirectionsAndKeepsPreviousOnDiagonalOrStop', () => {
    expect(facingFrom(1, 0, 'down')).toBe('right');
    expect(facingFrom(0, -1, 'right')).toBe('up');
    expect(facingFrom(0, 0, 'left')).toBe('left');
    expect(facingFrom(1, 1, 'right')).toBe('right'); // 눌린 축이면 유지
    expect(facingFrom(1, 1, 'up')).toBe('down'); // 아니면 세로
  });
});

describe('getSpawnPoint', () => {
  it('spawnsInFrontOfBuildingWhenFromGiven', () => {
    for (const b of BUILDINGS) {
      const door = doorOf(b);
      const spawn = getSpawnPoint(b.tier);
      expect(spawn).toEqual({ x: door.x, y: door.y + SPAWN_BELOW_DOOR, from: b.tier });
      // 건물 밖, 맵 안
      expect(inside(spawn, buildingRect(b))).toBe(false);
      expect(spawn.y - PLAYER_SIZE / 2).toBeGreaterThanOrEqual(buildingRect(b).y + buildingRect(b).height);
      expect(spawn.y + PLAYER_SIZE / 2).toBeLessThanOrEqual(MAP_HEIGHT);
    }
  });

  it('spawnsAtDefaultWhenFromInvalid', () => {
    for (const from of [null, undefined, '', 'HUGE', 'sme']) {
      expect(getSpawnPoint(from)).toEqual({ x: DEFAULT_SPAWN.x, y: DEFAULT_SPAWN.y, from: null });
    }
    expect(DEFAULT_SPAWN).toEqual({ x: MAP_WIDTH / 2, y: MAP_HEIGHT - 2 * TILE });
  });
});

describe('layout', () => {
  it('doorIsExcludedFromCollisionAndReachable', () => {
    for (const b of BUILDINGS) {
      const door = doorOf(b);
      const rects = collisionRects(b);
      // 문 칸은 충돌 사각형에 안 들어간다
      expect(rects.some((r) => inside(door, r))).toBe(false);
      // 충돌 사각형 + 문 칸 = 건물 전체 넓이
      const area = rects.reduce((sum, r) => sum + r.width * r.height, 0) + TILE * TILE;
      expect(area).toBe(b.widthTiles * b.heightTiles * TILE * TILE);
      // 문 바로 아래에 서면 진입 반경 안
      const standing = { x: door.x, y: doorRect(b).y + TILE + PLAYER_SIZE / 2 };
      expect(findNearbyDoor(standing, [door], DOOR_RADIUS)?.tier).toBe(b.tier);
    }
  });

  it('buildingsInsideMapAndNotOverlapping', () => {
    const rects = BUILDINGS.map(buildingRect);
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(MAP_WIDTH);
      expect(r.y + r.height).toBeLessThanOrEqual(MAP_HEIGHT);
    }
    rects.forEach((a, i) =>
      rects.slice(i + 1).forEach((b) => {
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(overlap).toBe(false);
      }),
    );
    // 기본 스폰은 어떤 건물 안도 아니다
    expect(rects.some((r) => inside(DEFAULT_SPAWN, r))).toBe(false);
  });

  it('largerCompaniesFurtherFromSpawn', () => {
    const doorY = Object.fromEntries(BUILDINGS.map((b) => [b.tier, doorOf(b).y]));
    expect(doorY.LARGE).toBeLessThan(doorY.MID!);
    for (const small of ['STARTUP', 'SME', 'SI']) {
      expect(doorY.MID).toBeLessThan(doorY[small]!);
    }
  });
});

describe('roads', () => {
  it('roadsDoNotRunUnderBuildings', async () => {
    const { ROADS } = await import('../config/world');
    for (const r of ROADS) {
      const road = { x: r.tileX * TILE, y: r.tileY * TILE, width: r.widthTiles * TILE, height: r.heightTiles * TILE };
      for (const b of BUILDINGS) {
        const a = buildingRect(b);
        const overlap = a.x < road.x + road.width && road.x < a.x + a.width && a.y < road.y + road.height && road.y < a.y + a.height;
        expect(overlap, `${b.tier} on road ${JSON.stringify(r)}`).toBe(false);
      }
    }
  });
});
