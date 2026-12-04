import { describe, expect, it } from 'vitest';

import { COMPANY_TIERS } from '../../api/types';
import { COMPANIES, REGIONS, companiesIn } from '../../test/companies';
import { LAYOUTS, layoutOf } from '../../test/regionLayouts';
import { DISTRICT_H, DISTRICT_W, MAP_HEIGHT, MAP_TILES_H, MAP_TILES_W, MAP_WIDTH, TILE, VIEW_HEIGHT, VIEW_WIDTH } from '../config/world';
import { doorTile } from '../logic/geometry';
import { matchBuildingsToCompanies } from '../town/companyMap';
import { findDistrictAt } from './districts';
import { buildRegionLayout } from './regionLayout';
import { buildCollision, boxesOverlap } from './collision';
import {
  EMPTY,
  MIN_GATE_WIDTH,
  buildBoundary,
  isSidewalk,
  nextWaypoint,
  tilesBetween,
  validateLayout,
  type Prop,
} from './townLayout';
import { BUSH, CROSSWALK, DOOR_MAT, DOOR_TILES, FENCE, MESH_FENCE, ROAD, TREE } from './urbanTiles';

const inRect = (x: number, y: number, r: { tileX: number; tileY: number; widthTiles: number; heightTiles: number }) =>
  x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;

const CASES = LAYOUTS.map((l) => ({ ...l, collision: buildCollision(l.layout) }));

describe('townLayout (지역 마을 7곳 공통)', () => {
  it('mapIs128x78WithTwelveDistricts', () => {
    expect([MAP_TILES_W, MAP_TILES_H]).toEqual([128, 78]);
    expect([MAP_WIDTH, MAP_HEIGHT]).toEqual([6144, 3744]);
    for (const { id, layout } of CASES) {
      expect([layout.width, layout.height], id).toEqual([128, 78]);
      expect(layout.districts, id).toHaveLength(12);
      expect(layout.districts.filter((d) => d.kind === 'plaza'), id).toHaveLength(1);
      expect(layout.districts.filter((d) => d.kind === 'park'), id).toHaveLength(1);
      expect(layout.districts.filter((d) => d.kind === 'company'), id).toHaveLength(10);
    }
  });

  it('regionLayoutDeterministicForSameSeed', () => {
    const region = REGIONS.find((r) => r.id === 'pangyo')!;
    const companies = companiesIn('pangyo');
    const a = buildRegionLayout(region, companies, region.mapSeed);
    // 같은 지역·회사·시드 → 똑같은 마을 (회사 목록 순서가 바뀌어도)
    expect(buildRegionLayout(region, companies, region.mapSeed)).toEqual(a);
    expect(buildRegionLayout(region, [...companies].reverse(), region.mapSeed)).toEqual(a);
    expect(a).toEqual(layoutOf('pangyo'));
    // 시드가 다르면 배치가 달라진다 (회사·건물 수는 같다)
    const seeds = [1, 2, 3, 4, 5].map((n) => buildRegionLayout(region, companies, region.mapSeed + n));
    const arrangement = (l: typeof a) => l.districts.map((d) => `${d.col},${d.row}:${d.kind}:${d.label}`).join('|');
    expect(new Set([a, ...seeds].map(arrangement)).size).toBeGreaterThan(1);
    for (const l of seeds) expect(l.buildings).toHaveLength(companies.length);
    // 지역마다 마을이 다르다
    expect(arrangement(layoutOf('pangyo'))).not.toBe(arrangement(layoutOf('giheung')));
  });

  it('districtsDoNotOverlap', () => {
    for (const { id, layout } of CASES) {
      const cells = new Map<string, string>();
      for (const d of layout.districts) {
        expect([d.rect.widthTiles, d.rect.heightTiles]).toEqual([DISTRICT_W, DISTRICT_H]);
        for (let y = d.rect.tileY; y < d.rect.tileY + d.rect.heightTiles; y++) {
          for (let x = d.rect.tileX; x < d.rect.tileX + d.rect.widthTiles; x++) {
            expect(cells.get(`${x},${y}`), `${id} ${d.key} overlaps at ${x},${y}`).toBeUndefined();
            cells.set(`${x},${y}`, d.key);
            // 구역은 대로·울타리와 겹치지 않는다
            expect(layout.roads.some((r) => inRect(x, y, r)), `${id} ${d.key} on road ${x},${y}`).toBe(false);
          }
        }
      }
      // 건물은 자기 지구 안에 있다
      for (const b of layout.buildings) {
        const d = layout.districts.find((x) => x.key === b.district)!;
        const inside = inRect(b.tileX, b.tileY, d.rect) && inRect(b.tileX + b.widthTiles - 1, b.tileY + b.heightTiles - 1, d.rect);
        expect(inside, `${id} ${b.companyId}`).toBe(true);
      }
    }
  });

  it('findDistrictAtReturnsBlockOfCompanyDomain', () => {
    for (const { id, layout } of CASES) {
      // 기본 스폰은 광장, 대로·맵 밖은 null
      expect(findDistrictAt(layout.districts, layout.spawn.x, layout.spawn.y)?.kind, id).toBe('plaza');
      const road = layout.roads[0]!;
      expect(findDistrictAt(layout.districts, (road.tileX + 1) * TILE, (road.tileY + 5) * TILE)).toBeNull();
      expect(findDistrictAt(layout.districts, -10, -10)).toBeNull();
      // 건물 문 앞은 그 회사 분야의 블록
      for (const b of layout.buildings) {
        const d = doorTile(b);
        const company = COMPANIES.find((c) => c.id === b.companyId)!;
        const district = findDistrictAt(layout.districts, (d.tileX + 0.5) * TILE, (d.tileY + 1.5) * TILE);
        expect(district?.domain, `${id} ${b.companyId}`).toBe(company.domain);
        expect(district?.key).toBe(b.district);
      }
    }
  });

  it('everyRegionCompanyHasBuilding', () => {
    for (const { id, layout } of CASES) {
      const here = COMPANIES.filter((c) => c.regionId === id);
      const match = matchBuildingsToCompanies(layout.buildings, here);
      expect(match.missing, id).toEqual([]);
      expect(match.tierMismatch, id).toEqual([]);
      // 그 지역 회사가 모두 한 채씩 (월드맵 회사 수 = 마을 건물 수)
      expect(new Set(layout.buildings.map((b) => b.companyId)).size, id).toBe(layout.buildings.length);
      expect(layout.buildings.map((b) => b.companyId).sort(), id).toEqual(here.map((c) => c.id).sort());
      // 블록마다 2~3채, 블록 이름은 분야 지구명 (같은 분야가 여럿이면 1지구, 2지구 …)
      for (const d of layout.districts.filter((x) => x.kind === 'company')) {
        const n = layout.buildings.filter((b) => b.district === d.key).length;
        expect(n, `${id} ${d.label}`).toBeGreaterThanOrEqual(2);
        expect(n, `${id} ${d.label}`).toBeLessThanOrEqual(3);
        expect(d.label, id).toMatch(/ (\d+)?지구$/);
      }
    }
    // 판교: 게임 블록이 여럿 → "게임 1지구"부터
    expect(layoutOf('pangyo').districts.map((d) => d.label)).toContain('게임 1지구');
  });

  it('layoutBuildingsDoNotOverlap', () => {
    for (const { id, layout } of CASES) {
      const cells = new Map<string, string>();
      for (const b of layout.buildings) {
        for (let y = b.tileY; y < b.tileY + b.heightTiles; y++) {
          for (let x = b.tileX; x < b.tileX + b.widthTiles; x++) {
            expect(cells.get(`${x},${y}`), `${id} ${b.companyId} overlaps at ${x},${y}`).toBeUndefined();
            cells.set(`${x},${y}`, b.companyId);
          }
        }
      }
      const propCells = new Set<string>();
      for (const p of layout.props) {
        p.tiles.forEach((_, i) => {
          const y = p.y - (p.tiles.length - 1 - i);
          const at = `${p.x},${y}`;
          expect(cells.has(at), `${id} ${p.name} on building at ${at}`).toBe(false);
          expect(propCells.has(at), `${id} ${p.name} on another prop at ${at}`).toBe(false);
          propCells.add(at);
        });
      }
    }
  });

  it('blockBuildingsShareDoorRow', () => {
    // 블록 건물은 한 줄: 문(맨 아래 줄)이 같은 높이, 정문이 위면 줄은 아래쪽
    for (const { id, layout } of CASES) {
      for (const d of layout.districts.filter((x) => x.kind === 'company')) {
        const here = layout.buildings.filter((b) => b.district === d.key);
        const doorRows = new Set(here.map((b) => doorTile(b).tileY));
        expect(doorRows.size, `${id} ${d.label}`).toBe(1);
        const row = [...doorRows][0]! - d.rect.tileY;
        if (d.entrance === 'top') expect(row, `${id} ${d.label}`).toBeGreaterThan(DISTRICT_H / 2);
        else expect(row, `${id} ${d.label}`).toBeLessThanOrEqual(DISTRICT_H / 2);
      }
    }
  });

  it('everyTierHasBuildingAndDoor', () => {
    const all = CASES.flatMap((c) => c.layout.buildings);
    for (const tier of COMPANY_TIERS) {
      expect(all.some((b) => b.tier === tier), tier).toBe(true);
    }
    for (const { id, layout, map } of CASES) {
      for (const b of layout.buildings) {
        const d = doorTile(b);
        // 문은 맨 아랫줄, objects에 문 타일 (충돌은 collision.test.ts: 건물 외곽 전체)
        expect(d.tileY).toBe(b.tileY + b.heightTiles - 1);
        expect(DOOR_TILES).toContain(map.layers.objects[d.tileY]![d.tileX]);
        // 맨 윗줄 지붕은 above, 그 아래는 objects
        for (let y = b.tileY; y < b.tileY + b.heightTiles; y++) {
          for (let x = b.tileX; x < b.tileX + b.widthTiles; x++) {
            const layer = y === b.tileY ? map.layers.above : map.layers.objects;
            expect(layer[y]![x], `${id} ${b.companyId} ${x},${y}`).not.toBe(EMPTY);
          }
        }
      }
    }
  });

  it('npcWaypointsAreOnSidewalk', () => {
    for (const { id, layout, map } of CASES) {
      const walkers = layout.npcRoutes.reduce((sum, r) => sum + r.walkers, 0);
      expect(walkers, id).toBeLessThanOrEqual(30);
      for (const d of layout.districts) {
        const here = layout.npcRoutes
          .filter((r) => r.points.every(([x, y]) => inRect(x, y, d.rect)))
          .reduce((sum, r) => sum + r.walkers, 0);
        expect(here, `${id} ${d.key}`).toBeGreaterThanOrEqual(2);
        expect(here, `${id} ${d.key}`).toBeLessThanOrEqual(3);
      }
      for (const route of layout.npcRoutes) {
        const pairs = route.points.map((p, i) => [p, route.points[(i + 1) % route.points.length]!] as const);
        for (const [a, b] of route.closed ? pairs : pairs.slice(0, -1)) {
          // 이웃 웨이포인트는 직선(같은 행·열)이고, 그 사이 모든 칸이 비어 있는 인도
          expect(a[0] === b[0] || a[1] === b[1], `${a} → ${b}`).toBe(true);
          for (const [x, y] of tilesBetween(a, b)) {
            expect(isSidewalk(map, x, y), `${id} ground ${x},${y}`).toBe(true);
            expect(map.layers.objects[y]![x], `${id} object ${x},${y}`).toBe(EMPTY);
          }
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
    for (const { id, layout } of CASES) {
      for (let top = 0; top <= MAP_TILES_H - viewH; top += 3) {
        for (let left = 0; left <= MAP_TILES_W - viewW; left += 3) {
          const visible = layout.props.filter((p) => p.x >= left && p.x < left + viewW && p.y >= top && p.y < top + viewH).length;
          expect(visible, `${id} view at ${left},${top}`).toBeGreaterThanOrEqual(8);
        }
      }
    }
  });

  it('borderFenceEnclosesMap', () => {
    const { collision, map } = CASES[0]!;
    const covered = (x: number, y: number) =>
      collision.boxes.some((b) => b.kind === 'fence' && x >= b.x && x + 1 <= b.x + b.w && y >= b.y && y + 1 <= b.y + b.h);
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
    for (const { id, layout, map, collision } of CASES) {
      const cars = layout.props.filter((p) => p.kind === 'car');
      const slots = layout.parkingSlots;
      expect(cars.length, id).toBeGreaterThan(10);
      expect(slots.some((s) => s.kind === 'curb'), id).toBe(true);
      for (const car of cars) {
        expect(slots.some((s) => s.x === car.x && s.y === car.y), `${id} car ${car.x},${car.y}`).toBe(true);
      }
      // 빈 주차 칸에는 P가 보인다 (차가 서 있는 칸은 차가 덮는다)
      for (const s of slots) {
        expect(map.layers.ground[s.y]![s.x], `${id} slot ${s.x},${s.y}`).toBe(ROAD.parking);
      }
      // 주차장 칸은 공장 지구 안, 가장자리 주차 칸은 세로 대로의 맨 바깥 차선
      for (const s of slots.filter((x) => x.kind === 'lot')) {
        expect(findDistrictAt(layout.districts, (s.x + 0.5) * TILE, (s.y + 0.5) * TILE)?.theme, id).toBe('factory');
      }
      for (const s of slots.filter((x) => x.kind === 'curb')) {
        const road = layout.roads.find((r) => inRect(s.x, s.y, r))!;
        expect(road.heightTiles).toBeGreaterThan(road.widthTiles);
        expect([road.tileX, road.tileX + road.widthTiles - 1]).toContain(s.x);
      }
      // 차도 자체는 막지 않는다: 차가 없는 도로 칸에는 충돌 박스가 없다
      const carCells = new Set(cars.flatMap((c) => [`${c.x},${c.y}`, `${c.x},${c.y - 1}`]));
      for (const r of layout.roads) {
        for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) {
          for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) {
            if (carCells.has(`${x},${y}`)) continue;
            const hit = collision.boxes.find((b) => boxesOverlap(b, { x, y, w: 1, h: 1 }));
            expect(hit, `${id} road ${x},${y} blocked by ${hit?.kind}`).toBeUndefined();
          }
        }
      }
    }
    // 공장(임베디드) 블록이 있는 지역에는 주차장도 있다
    expect(layoutOf('giheung').parkingSlots.some((s) => s.kind === 'lot')).toBe(true);
  });

  it('carsNeverOverlapCrosswalkOrLaneCenter', () => {
    const crosswalk = new Set<number>([...Object.values(CROSSWALK.onHorizontalRoad), ...Object.values(CROSSWALK.onVerticalRoad)]);
    for (const { id, layout, map } of CASES) {
      expect(validateLayout(layout, map), id).toEqual({
        cars: layout.props.filter((p) => p.kind === 'car').length,
        slots: layout.parkingSlots.length,
        invalid: 0,
      });
      for (const car of layout.props.filter((p) => p.kind === 'car')) {
        for (const y of [car.y - 1, car.y]) {
          expect(crosswalk.has(map.layers.deco[y]![car.x]!), `${id} crosswalk ${car.x},${y}`).toBe(false);
          expect(isSidewalk(map, car.x, y), `${id} sidewalk ${car.x},${y}`).toBe(false);
          expect(layout.roads.filter((r) => inRect(car.x, y, r)).length, `${id} intersection ${car.x},${y}`).toBeLessThanOrEqual(1);
        }
      }
    }
    // 규칙을 어기면 예외: 차로 가운데·횡단보도·인도에 세운 차
    const base = layoutOf('pangyo');
    const v = base.roads.find((r) => r.heightTiles > r.widthTiles)!;
    const h = base.roads.find((r) => r.widthTiles > r.heightTiles)!;
    const bad = (x: number, y: number) => {
      const car: Prop = { name: 'car', kind: 'car', x, y, tiles: [400, 427], mode: 'solid' };
      const layout = { ...base, props: [...base.props, car], parkingSlots: [...base.parkingSlots, { x, y, kind: 'curb' as const }] };
      return () => validateLayout(layout);
    };
    expect(bad(v.tileX + 1, 10)).toThrow(/lane center/);
    expect(bad(v.tileX, h.tileY - 1)).toThrow(/crosswalk/);
    expect(bad(v.tileX - 1, 10)).toThrow(/sidewalk/);
    expect(bad(v.tileX, h.tileY + 1)).toThrow(/intersection/);
    // 주차 칸이 아닌 곳
    const stray: Prop = { name: 'car', kind: 'car', x: v.tileX, y: 10, tiles: [400, 427], mode: 'solid' };
    expect(() => validateLayout({ ...base, props: [...base.props, stray] })).toThrow(/not on parking slot/);
    // 건물이 겹치거나 블록에 출입구가 없으면 예외
    const [b0, b1] = base.buildings;
    expect(() => validateLayout({ ...base, buildings: [b0!, { ...b1!, tileX: b0!.tileX, tileY: b0!.tileY }] })).toThrow(/overlaps/);
    expect(() => validateLayout({ ...base, gates: base.gates.filter((g) => g.district !== b0!.district) })).toThrow(/gate/);
  });

  it('everyDistrictBoundaryHasGate', () => {
    const fenceTiles = new Set<number>([...Object.values(FENCE), ...Object.values(MESH_FENCE)]);
    for (const { id, layout, map, collision } of CASES) {
      const blocked = (x: number, y: number) => collision.boxes.some((b) => boxesOverlap(b, { x, y, w: 1, h: 1 }));
      for (const d of layout.districts.filter((x) => x.entrance !== null)) {
        const gates = layout.gates.filter((g) => g.district === d.key);
        expect(gates.length, `${id} ${d.key}`).toBeGreaterThanOrEqual(2);
        expect(gates.filter((g) => g.main).map((g) => g.side), `${id} ${d.key}`).toEqual([d.entrance]);
        for (const g of gates) {
          const where = `${id} ${d.label} ${g.side}`;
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
            const pillar = layout.props.find((p) => p.x === x && p.y === y);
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
            const p = layout.props.find((q) => q.x === x && q.y === y)!;
            expect(p, `${id} ${d.key} ring ${x},${y}`).toBeDefined();
            if (p.name === 'fence') expect(fenceTiles.has(p.tiles[0]!), `${id} ${d.key} fence tile ${x},${y}`).toBe(true);
            else expect(['gate', 'pillar'], `${id} ${d.key} ring ${x},${y}`).toContain(p.name);
          }
        }
      }
      // 문 앞 1칸은 매트
      for (const b of layout.buildings) {
        const dt = doorTile(b);
        expect(map.layers.deco[dt.tileY + 1]![dt.tileX], `${id} ${b.companyId}`).toBe(DOOR_MAT);
      }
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
    for (const { id, layout } of CASES) {
      const trees = layout.props.filter((p) => p.kind === 'tree' || p.tiles.some((t) => treeLike.has(t)));
      expect(trees.length, id).toBeGreaterThan(0);
      const at = new Set(trees.map((t) => `${t.x},${t.y}`));
      for (const t of trees) {
        // 같은 행·열로 3그루 연속 금지, 이웃 나무와는 2칸 이상 띄운다
        for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
          for (const k of [1, 2]) {
            expect(at.has(`${t.x + dx * k},${t.y + dy * k}`), `${id} tree gap at ${t.x},${t.y}`).toBe(false);
          }
        }
      }
      // 지구 경계 줄에는 나무가 없다 (경계는 울타리만)
      for (const d of layout.districts.filter((x) => x.entrance !== null)) {
        const x0 = d.rect.tileX + 1;
        const y0 = d.rect.tileY + 1;
        const x1 = d.rect.tileX + DISTRICT_W - 2;
        const y1 = d.rect.tileY + DISTRICT_H - 2;
        for (const t of trees) {
          const onRing = t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1 && (t.x === x0 || t.x === x1 || t.y === y0 || t.y === y1);
          expect(onRing, `${id} ${d.key} tree on boundary ${t.x},${t.y}`).toBe(false);
        }
      }
    }
  });
});
