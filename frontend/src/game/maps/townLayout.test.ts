import { describe, expect, it } from 'vitest';

import { COMPANY_DOMAINS, COMPANY_TIERS } from '../../api/types';
import { COMPANIES } from '../../test/companies';
import {
  DEFAULT_SPAWN,
  DISTRICT_H,
  DISTRICT_W,
  MAP_HEIGHT,
  MAP_TILES_H,
  MAP_TILES_W,
  MAP_WIDTH,
  TILE,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from '../config/world';
import { doorTile } from '../logic/geometry';
import { matchBuildingsToCompanies } from '../town/companyMap';
import { DISTRICTS, findDistrictAt } from './districts';
import {
  BUILDINGS,
  EMPTY,
  TOWN_LAYOUT,
  composeTown,
  isSidewalk,
  nextWaypoint,
  tilesBetween,
} from './townLayout';
import { TOWN_COLLISION } from './collision';
import { DOOR_TILES } from './urbanTiles';

const map = composeTown(TOWN_LAYOUT);
const inRect = (x: number, y: number, r: { tileX: number; tileY: number; widthTiles: number; heightTiles: number }) =>
  x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;

describe('townLayout', () => {
  it('mapIs96x66WithNineDistricts', () => {
    expect([MAP_TILES_W, MAP_TILES_H]).toEqual([96, 66]);
    expect([MAP_WIDTH, MAP_HEIGHT]).toEqual([4608, 3168]);
    expect(TOWN_LAYOUT.districts).toHaveLength(9);
    // 7개 분야 + 스타트업·SI 거리 + 광장
    const keys = TOWN_LAYOUT.districts.map((d) => d.key);
    expect(keys).toEqual(expect.arrayContaining([...COMPANY_DOMAINS, 'STARTUP_SI', 'PLAZA']));
    expect(BUILDINGS).toHaveLength(26);
  });

  it('districtsDoNotOverlap', () => {
    const cells = new Map<string, string>();
    for (const d of DISTRICTS) {
      expect([d.rect.widthTiles, d.rect.heightTiles]).toEqual([DISTRICT_W, DISTRICT_H]);
      for (let y = d.rect.tileY; y < d.rect.tileY + d.rect.heightTiles; y++) {
        for (let x = d.rect.tileX; x < d.rect.tileX + d.rect.widthTiles; x++) {
          expect(cells.get(`${x},${y}`), `${d.key} overlaps at ${x},${y}`).toBeUndefined();
          cells.set(`${x},${y}`, d.key);
          // 구역은 대로·울타리와 겹치지 않는다
          expect(TOWN_LAYOUT.roads.some((r) => inRect(x, y, r)), `${d.key} on road ${x},${y}`).toBe(false);
          expect(x > 0 && y > 0 && x < MAP_TILES_W - 1 && y < MAP_TILES_H - 1).toBe(true);
        }
      }
    }
    // 건물은 자기 지구 안에 있다
    for (const b of BUILDINGS) {
      const d = DISTRICTS.find((x) => x.key === b.district)!;
      expect(inRect(b.tileX, b.tileY, d.rect) && inRect(b.tileX + b.widthTiles - 1, b.tileY + b.heightTiles - 1, d.rect), b.companyId).toBe(true);
    }
  });

  it('findDistrictAtReturnsCorrectDomain', () => {
    const center = (key: string) => {
      const d = DISTRICTS.find((x) => x.key === key)!;
      return { x: (d.rect.tileX + d.rect.widthTiles / 2) * TILE, y: (d.rect.tileY + d.rect.heightTiles / 2) * TILE };
    };
    for (const key of [...COMPANY_DOMAINS, 'STARTUP_SI', 'PLAZA']) {
      const p = center(key);
      expect(findDistrictAt(p.x, p.y)?.key).toBe(key);
    }
    // 기본 스폰은 광장, 대로·맵 밖은 null
    expect(findDistrictAt(DEFAULT_SPAWN.x, DEFAULT_SPAWN.y)?.key).toBe('PLAZA');
    const road = TOWN_LAYOUT.roads[0]!;
    expect(findDistrictAt((road.tileX + 1) * TILE, (road.tileY + 5) * TILE)).toBeNull();
    expect(findDistrictAt(-10, -10)).toBeNull();
    // 각 회사 건물 문 앞은 그 회사 분야의 지구
    for (const b of BUILDINGS) {
      const d = doorTile(b);
      const company = COMPANIES.find((c) => c.id === b.companyId)!;
      const expected = company.tier === 'STARTUP' || company.tier === 'SI' ? 'STARTUP_SI' : company.domain;
      expect(findDistrictAt((d.tileX + 0.5) * TILE, (d.tileY + 1.5) * TILE)?.key, b.companyId).toBe(expected);
    }
  });

  it('everyLayoutBuildingMapsToCatalogCompany', () => {
    const match = matchBuildingsToCompanies(BUILDINGS, COMPANIES);
    expect(match.missing).toEqual([]);
    expect(match.tierMismatch).toEqual([]);
    // 카탈로그 26곳이 모두 마을에 한 채씩 있다
    expect(new Set(BUILDINGS.map((b) => b.companyId)).size).toBe(BUILDINGS.length);
    expect([...match.byId.keys()].sort()).toEqual(COMPANIES.map((c) => c.id).sort());
    // 목록이 없으면(불러오기 실패) 전부 "준비 중"
    expect(matchBuildingsToCompanies(BUILDINGS, null).missing).toHaveLength(BUILDINGS.length);
  });

  it('layoutBuildingsDoNotOverlap', () => {
    const cells = new Map<string, string>();
    for (const b of BUILDINGS) {
      for (let y = b.tileY; y < b.tileY + b.heightTiles; y++) {
        for (let x = b.tileX; x < b.tileX + b.widthTiles; x++) {
          expect(cells.get(`${x},${y}`), `${b.companyId} overlaps at ${x},${y}`).toBeUndefined();
          cells.set(`${x},${y}`, b.companyId);
        }
      }
    }
    const propCells = new Set<string>();
    for (const p of TOWN_LAYOUT.props) {
      p.tiles.forEach((_, i) => {
        const y = p.y - (p.tiles.length - 1 - i);
        const at = `${p.x},${y}`;
        expect(cells.has(at), `${p.name} on building at ${at}`).toBe(false);
        expect(propCells.has(at), `${p.name} on another prop at ${at}`).toBe(false);
        propCells.add(at);
      });
    }
  });

  it('districtPlacesLargerCompaniesDeeper', () => {
    // 입구에서 안쪽으로 들어간 깊이(입구 방향 축): 중소 < 중견 < 대기업
    for (const d of DISTRICTS.filter((x) => (COMPANY_DOMAINS as readonly string[]).includes(x.key))) {
      const gate = {
        top: { x: d.rect.tileX + DISTRICT_W / 2, y: d.rect.tileY },
        bottom: { x: d.rect.tileX + DISTRICT_W / 2, y: d.rect.tileY + DISTRICT_H },
        left: { x: d.rect.tileX, y: d.rect.tileY + DISTRICT_H / 2 },
        right: { x: d.rect.tileX + DISTRICT_W, y: d.rect.tileY + DISTRICT_H / 2 },
      }[d.entrance!];
      const dist = (tier: string) => {
        const b = BUILDINGS.find((x) => x.district === d.key && x.tier === tier)!;
        const c = { x: b.tileX + b.widthTiles / 2, y: b.tileY + b.heightTiles / 2 };
        return d.entrance === 'top' || d.entrance === 'bottom' ? Math.abs(c.y - gate.y) : Math.abs(c.x - gate.x);
      };
      expect(dist('SME'), d.key).toBeLessThan(dist('MID'));
      expect(dist('MID'), d.key).toBeLessThan(dist('LARGE'));
    }
  });

  it('everyTierHasBuildingAndDoor', () => {
    for (const tier of COMPANY_TIERS) {
      expect(BUILDINGS.some((b) => b.tier === tier), tier).toBe(true);
    }
    for (const b of BUILDINGS) {
      const d = doorTile(b);
      // 문은 맨 아랫줄, objects에 문 타일 (충돌은 collision.test.ts: 건물 외곽 전체)
      expect(d.tileY).toBe(b.tileY + b.heightTiles - 1);
      expect(DOOR_TILES).toContain(map.layers.objects[d.tileY]![d.tileX]);
      // 맨 윗줄 지붕은 above, 그 아래는 objects
      for (let y = b.tileY; y < b.tileY + b.heightTiles; y++) {
        for (let x = b.tileX; x < b.tileX + b.widthTiles; x++) {
          const layer = y === b.tileY ? map.layers.above : map.layers.objects;
          expect(layer[y]![x], `${b.companyId} ${x},${y}`).not.toBe(EMPTY);
        }
      }
    }
  });

  it('npcWaypointsAreOnSidewalk', () => {
    const walkers = TOWN_LAYOUT.npcRoutes.reduce((sum, r) => sum + r.walkers, 0);
    expect(walkers).toBeLessThanOrEqual(20);
    // 지구마다 2~3명
    for (const d of DISTRICTS) {
      const here = TOWN_LAYOUT.npcRoutes
        .filter((r) => r.points.every(([x, y]) => inRect(x, y, d.rect)))
        .reduce((sum, r) => sum + r.walkers, 0);
      expect(here, d.key).toBeGreaterThanOrEqual(2);
      expect(here, d.key).toBeLessThanOrEqual(3);
    }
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
    for (let top = 0; top <= MAP_TILES_H - viewH; top += 3) {
      for (let left = 0; left <= MAP_TILES_W - viewW; left += 3) {
        const visible = TOWN_LAYOUT.props.filter(
          (p) => p.x >= left && p.x < left + viewW && p.y >= top && p.y < top + viewH,
        ).length;
        expect(visible, `view at ${left},${top}`).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('borderFenceEnclosesMap', () => {
    // 울타리 박스로 둘러싸여 맵 밖으로 못 나간다
    const covered = (x: number, y: number) =>
      TOWN_COLLISION.boxes.some((b) => b.kind === 'fence' && x >= b.x && x + 1 <= b.x + b.w && y >= b.y && y + 1 <= b.y + b.h);
    for (let x = 0; x < map.width; x++) {
      expect(covered(x, 0), `top ${x}`).toBe(true);
      expect(covered(x, map.height - 1), `bottom ${x}`).toBe(true);
    }
    for (let y = 0; y < map.height; y++) {
      expect(covered(0, y), `left ${y}`).toBe(true);
      expect(covered(map.width - 1, y), `right ${y}`).toBe(true);
    }
  });
});
