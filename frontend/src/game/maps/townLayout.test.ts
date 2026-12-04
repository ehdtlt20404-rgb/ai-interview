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
  MIN_GATE_WIDTH,
  TOWN_LAYOUT,
  buildBoundary,
  composeTown,
  isSidewalk,
  nextWaypoint,
  tilesBetween,
  validateLayout,
  type Prop,
} from './townLayout';
import { TOWN_COLLISION, boxesOverlap } from './collision';
import { BUSH, CROSSWALK, DOOR_MAT, DOOR_TILES, FENCE, MESH_FENCE, ROAD, TREE } from './urbanTiles';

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

  it('carsOnlyOnParkingSlots', () => {
    const cars = TOWN_LAYOUT.props.filter((p) => p.kind === 'car');
    const slots = TOWN_LAYOUT.parkingSlots;
    expect(cars.length).toBeGreaterThan(10);
    expect(slots.some((s) => s.kind === 'curb')).toBe(true);
    expect(slots.some((s) => s.kind === 'lot')).toBe(true);
    for (const car of cars) {
      expect(slots.some((s) => s.x === car.x && s.y === car.y), `car ${car.x},${car.y}`).toBe(true);
    }
    // 빈 주차 칸에는 P가 보인다 (차가 서 있는 칸은 차가 덮는다)
    for (const s of slots) {
      expect(map.layers.ground[s.y]![s.x], `slot ${s.x},${s.y}`).toBe(ROAD.parking);
    }
    // 주차장 칸은 공장 지구 안, 가장자리 주차 칸은 세로 대로의 맨 바깥 차선
    for (const s of slots.filter((x) => x.kind === 'lot')) {
      expect(findDistrictAt((s.x + 0.5) * TILE, (s.y + 0.5) * TILE)?.theme).toBe('factory');
    }
    for (const s of slots.filter((x) => x.kind === 'curb')) {
      const road = TOWN_LAYOUT.roads.find((r) => inRect(s.x, s.y, r))!;
      expect(road.heightTiles).toBeGreaterThan(road.widthTiles);
      expect([road.tileX, road.tileX + road.widthTiles - 1]).toContain(s.x);
    }
    // 차도 자체는 막지 않는다: 차가 없는 도로 칸에는 충돌 박스가 없다
    const carCells = new Set(cars.flatMap((c) => [`${c.x},${c.y}`, `${c.x},${c.y - 1}`]));
    for (const r of TOWN_LAYOUT.roads) {
      for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) {
        for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) {
          if (carCells.has(`${x},${y}`)) continue;
          const hit = TOWN_COLLISION.boxes.find((b) => boxesOverlap(b, { x, y, w: 1, h: 1 }));
          expect(hit, `road ${x},${y} blocked by ${hit?.kind}`).toBeUndefined();
        }
      }
    }
  });

  it('carsNeverOverlapCrosswalkOrLaneCenter', () => {
    expect(validateLayout(TOWN_LAYOUT, map)).toEqual({
      cars: TOWN_LAYOUT.props.filter((p) => p.kind === 'car').length,
      slots: TOWN_LAYOUT.parkingSlots.length,
      invalid: 0,
    });
    const crosswalk = new Set<number>([...Object.values(CROSSWALK.onHorizontalRoad), ...Object.values(CROSSWALK.onVerticalRoad)]);
    for (const car of TOWN_LAYOUT.props.filter((p) => p.kind === 'car')) {
      for (const y of [car.y - 1, car.y]) {
        expect(crosswalk.has(map.layers.deco[y]![car.x]!), `crosswalk ${car.x},${y}`).toBe(false);
        expect(isSidewalk(map, car.x, y), `sidewalk ${car.x},${y}`).toBe(false);
        expect(TOWN_LAYOUT.roads.filter((r) => inRect(car.x, y, r)).length, `intersection ${car.x},${y}`).toBeLessThanOrEqual(1);
      }
    }
    // 규칙을 어기면 예외: 차로 가운데·횡단보도·인도에 세운 차
    const v = TOWN_LAYOUT.roads.find((r) => r.heightTiles > r.widthTiles)!;
    const h = TOWN_LAYOUT.roads.find((r) => r.widthTiles > r.heightTiles)!;
    const bad = (x: number, y: number) => {
      const car: Prop = { name: 'car', kind: 'car', x, y, tiles: [400, 427], mode: 'solid' };
      const layout = { ...TOWN_LAYOUT, props: [...TOWN_LAYOUT.props, car], parkingSlots: [...TOWN_LAYOUT.parkingSlots, { x, y, kind: 'curb' as const }] };
      return () => validateLayout(layout);
    };
    expect(bad(v.tileX + 1, 10)).toThrow(/lane center/);
    expect(bad(v.tileX, h.tileY - 1)).toThrow(/crosswalk/);
    expect(bad(v.tileX - 1, 10)).toThrow(/sidewalk/);
    expect(bad(v.tileX, h.tileY + 1)).toThrow(/intersection/);
    // 주차 칸이 아닌 곳
    const stray: Prop = { name: 'car', kind: 'car', x: v.tileX, y: 10, tiles: [400, 427], mode: 'solid' };
    expect(() => validateLayout({ ...TOWN_LAYOUT, props: [...TOWN_LAYOUT.props, stray] })).toThrow(/not on parking slot/);
  });

  it('everyDistrictBoundaryHasGate', () => {
    const fenceTiles = new Set<number>([...Object.values(FENCE), ...Object.values(MESH_FENCE)]);
    const blocked = (x: number, y: number) => TOWN_COLLISION.boxes.some((b) => boxesOverlap(b, { x, y, w: 1, h: 1 }));
    for (const d of DISTRICTS.filter((x) => x.entrance !== null)) {
      const gates = TOWN_LAYOUT.gates.filter((g) => g.district === d.key);
      expect(gates.length, d.key).toBeGreaterThanOrEqual(1);
      expect(gates.filter((g) => g.main).map((g) => g.side), d.key).toEqual([d.entrance]);
      for (const g of gates) {
        const where = `${d.key} ${g.side}`;
        expect(g.cells.length, where).toBeGreaterThanOrEqual(MIN_GATE_WIDTH);
        // 개구부는 열려 있고, 밝은 바닥(개구부 + 안쪽 1줄)
        for (const [x, y] of g.cells) expect(blocked(x, y), `${where} open ${x},${y}`).toBe(false);
        for (const [x, y] of g.floorCells) expect(map.layers.ground[y]![x], `${where} floor`).toBe(g.floorTile);
        // 양옆은 기둥 (울타리 줄 위, 막힘)
        const [ax, ay] = g.cells[0]!;
        const [bx, by] = g.cells[g.cells.length - 1]!;
        const horizontal = ay === by;
        const sides = horizontal ? [[ax - 1, ay], [bx + 1, by]] : [[ax, ay - 1], [bx, by + 1]];
        for (const [x, y] of sides) {
          const pillar = TOWN_LAYOUT.props.find((p) => p.x === x && p.y === y);
          expect(pillar && ['gate', 'pillar'].includes(pillar.name), `${where} pillar ${x},${y}`).toBe(true);
          expect(blocked(x!, y!), `${where} pillar blocks ${x},${y}`).toBe(true);
        }
      }
      // 경계 줄의 나머지는 모두 울타리 타일
      const ring = { tileX: d.rect.tileX + 1, tileY: d.rect.tileY + 1, widthTiles: DISTRICT_W - 2, heightTiles: DISTRICT_H - 2 };
      const open = new Set(gates.flatMap((g) => g.cells.map(([x, y]) => `${x},${y}`)));
      for (let y = ring.tileY; y < ring.tileY + ring.heightTiles; y++) {
        for (let x = ring.tileX; x < ring.tileX + ring.widthTiles; x++) {
          const onRing = y === ring.tileY || y === ring.tileY + ring.heightTiles - 1 || x === ring.tileX || x === ring.tileX + ring.widthTiles - 1;
          if (!onRing || open.has(`${x},${y}`)) continue;
          const p = TOWN_LAYOUT.props.find((q) => q.x === x && q.y === y)!;
          expect(p, `${d.key} ring ${x},${y}`).toBeDefined();
          if (p.name === 'fence') expect(fenceTiles.has(p.tiles[0]!), `${d.key} fence tile ${x},${y}`).toBe(true);
          else expect(['gate', 'pillar'], `${d.key} ring ${x},${y}`).toContain(p.name);
        }
      }
    }
    // 문 앞 1칸은 매트
    for (const b of BUILDINGS) {
      const dt = doorTile(b);
      expect(map.layers.deco[dt.tileY + 1]![dt.tileX], b.companyId).toBe(DOOR_MAT);
    }
    // 개구부가 좁거나 기둥 자리가 없으면 예외
    const rect = { tileX: 0, tileY: 0, widthTiles: 12, heightTiles: 8 };
    expect(() => buildBoundary(rect, [{ side: 'top', start: 4, width: 2, pillar: 'post' }], FENCE)).toThrow(/narrow/);
    expect(() => buildBoundary(rect, [{ side: 'top', start: 1, width: 3, pillar: 'post' }], FENCE)).toThrow(/pillars/);
    const ok = buildBoundary(rect, [{ side: 'left', start: 2, width: 3, pillar: 'post' }], FENCE);
    expect(ok.openings).toEqual([{ side: 'left', cells: [[0, 2], [0, 3], [0, 4]] }]);
    // 둘레 36칸 - 개구부 3 = 울타리 31 + 기둥 2
    expect(ok.props).toHaveLength(33);
  });

  it('noTreeRowUsedAsBoundary', () => {
    // 나무처럼 보이는 것: 나무 소품 + 나무 모양 덤불 타일
    const treeLike = new Set<number>([...Object.values(TREE).flat(), BUSH.round, BUSH.pine, BUSH.roundTree, BUSH.orangeSmall]);
    const trees = TOWN_LAYOUT.props.filter((p) => p.kind === 'tree' || p.tiles.some((t) => treeLike.has(t)));
    expect(trees.length).toBeGreaterThan(0);
    const at = new Set(trees.map((t) => `${t.x},${t.y}`));
    for (const t of trees) {
      // 같은 행·열로 3그루 연속 금지, 이웃 나무와는 2칸 이상 띄운다
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        const run = [1, 2].filter((k) => at.has(`${t.x + dx * k},${t.y + dy * k}`)).length;
        expect(run, `tree row at ${t.x},${t.y}`).toBeLessThan(2);
        for (const k of [1, 2]) {
          expect(at.has(`${t.x + dx * k},${t.y + dy * k}`), `tree gap at ${t.x},${t.y}`).toBe(false);
        }
      }
    }
    // 지구 경계 줄에는 나무가 없다 (경계는 울타리만)
    for (const d of DISTRICTS.filter((x) => x.entrance !== null)) {
      const x0 = d.rect.tileX + 1;
      const y0 = d.rect.tileY + 1;
      const x1 = d.rect.tileX + DISTRICT_W - 2;
      const y1 = d.rect.tileY + DISTRICT_H - 2;
      for (const t of trees) {
        const onRing = t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1 && (t.x === x0 || t.x === x1 || t.y === y0 || t.y === y1);
        expect(onRing, `${d.key} tree on boundary ${t.x},${t.y}`).toBe(false);
      }
    }
  });
});
