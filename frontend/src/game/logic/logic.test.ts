import { describe, expect, it } from 'vitest';

import { layoutOf } from '../../test/regionLayouts';
import { MAP_HEIGHT, MAP_WIDTH, SPAWN_BELOW_DOOR, TILE, TILE_SCALE } from '../config/world';
import { footRectAt } from '../maps/collision';

const LAYOUT = layoutOf('pangyo');
const BUILDINGS = LAYOUT.buildings;
const DEFAULT_SPAWN = LAYOUT.spawn;
import { findNearbyDoor } from './doors';
import { buildingRect, doorOf, type Door, type Rect } from './geometry';
import { facingFrom, normalizeVelocity, resolveBlockedAxes } from './movement';
import { getSpawnPoint } from './spawn';

const DOORS: Door[] = [
  { companyId: 'a-sme', tier: 'SME', x: 100, y: 100 },
  { companyId: 'b-mid', tier: 'MID', x: 300, y: 100 },
];

const inside = (p: { x: number; y: number }, r: Rect) =>
  p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;

describe('findNearbyDoor', () => {
  it('findsDoorWithinRadius', () => {
    expect(findNearbyDoor({ x: 100, y: 130 }, DOORS, 40)).toEqual({ companyId: 'a-sme', tier: 'SME', x: 100, y: 100, distance: 30 });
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

describe('resolveBlockedAxes', () => {
  const none = { left: false, right: false, up: false, down: false };
  it('zeroesOnlyBlockedAxisAndKeepsOtherAxisAsIs', () => {
    const diag = normalizeVelocity(1, 1, 160);
    // 아래가 막히면 세로만 0, 가로는 정규화된 값 그대로 (다시 키우지 않는다)
    expect(resolveBlockedAxes(diag, { ...none, down: true })).toEqual({ vx: diag.vx, vy: 0 });
    expect(resolveBlockedAxes(diag, { ...none, right: true })).toEqual({ vx: 0, vy: diag.vy });
    // 반대쪽이 막힌 건 상관없다
    expect(resolveBlockedAxes(diag, { ...none, up: true, left: true })).toEqual(diag);
    expect(resolveBlockedAxes({ vx: -160, vy: 0 }, { ...none, left: true })).toEqual({ vx: 0, vy: 0 });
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
  it('returnSpawnByCompanyIdAndLegacyTier', () => {
    for (const b of BUILDINGS) {
      const door = doorOf(b);
      const spawn = getSpawnPoint(b.companyId, LAYOUT);
      expect(spawn).toEqual({ x: door.x, y: door.y + SPAWN_BELOW_DOOR, from: b.companyId });
      // 건물 밖, 맵 안
      expect(inside(spawn, buildingRect(b))).toBe(false);
      const foot = footRectAt(spawn.x, spawn.y, TILE_SCALE);
      expect(foot.y).toBeGreaterThanOrEqual(buildingRect(b).y + buildingRect(b).height);
      expect(foot.y + foot.h).toBeLessThanOrEqual(MAP_HEIGHT);
    }
    // 예전 주소 ?from={tier}: 그 규모의 첫 건물 앞
    for (const tier of ['STARTUP', 'SME', 'SI', 'MID', 'LARGE'] as const) {
      const first = BUILDINGS.find((b) => b.tier === tier)!;
      expect(getSpawnPoint(tier, LAYOUT)).toEqual(getSpawnPoint(first.companyId, LAYOUT));
    }
  });

  it('spawnsAtDefaultWhenFromInvalid', () => {
    for (const from of [null, undefined, '', 'HUGE', 'sme', 'no-such-company']) {
      expect(getSpawnPoint(from, LAYOUT)).toEqual({ x: DEFAULT_SPAWN.x, y: DEFAULT_SPAWN.y, from: null });
    }
    // 기본 스폰은 광장 분수 아래
    const plaza = LAYOUT.districts.find((d) => d.kind === 'plaza')!;
    expect(DEFAULT_SPAWN.x).toBe((plaza.rect.tileX + plaza.rect.widthTiles / 2) * TILE);
  });
});

describe('layout', () => {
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

});

describe('roads', () => {
  it('roadsDoNotRunUnderBuildings', async () => {
    const { ROADS } = await import('../config/world');
    for (const r of ROADS) {
      const road = { x: r.tileX * TILE, y: r.tileY * TILE, width: r.widthTiles * TILE, height: r.heightTiles * TILE };
      for (const b of BUILDINGS) {
        const a = buildingRect(b);
        const overlap = a.x < road.x + road.width && road.x < a.x + a.width && a.y < road.y + road.height && road.y < a.y + a.height;
        expect(overlap, `${b.companyId} on road ${JSON.stringify(r)}`).toBe(false);
      }
    }
  });
});

describe('viewport', () => {
  it('zoomsOutBelowMinimumViewport', async () => {
    const { townZoomFor, worldToScreen } = await import('./viewport');
    expect(townZoomFor(1280, 800)).toBe(1);
    expect(townZoomFor(1024, 640)).toBe(1); // 경계는 그대로
    expect(townZoomFor(1023, 800)).toBe(0.75);
    expect(townZoomFor(1280, 639)).toBe(0.75);
    // 월드 → 화면: 카메라 왼쪽 위를 빼고 줌을 곱한다
    expect(worldToScreen(600, 500, { x: 200, y: 100, zoom: 0.75 })).toEqual({ x: 300, y: 300 });
  });
});
