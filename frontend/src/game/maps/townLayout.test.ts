import { describe, expect, it } from 'vitest';

import { COMPANY_TIERS } from '../../api/types';
import { COMPANIES, REGIONS, companiesIn } from '../../test/companies';
import { LAYOUTS, layoutOf } from '../../test/regionLayouts';
import { MAP_HEIGHT, MAP_TILES_H, MAP_TILES_W, MAP_WIDTH, TILE, VIEW_HEIGHT, VIEW_WIDTH } from '../config/world';
import { doorTile } from '../logic/geometry';
import { NOT_READY_LABEL, buildingSigns, matchBuildingsToCompanies } from '../town/companyMap';
import { buildingDensity, streetCells } from './city/density';
import { findNeighborhoodAt } from './city/neighborhoods';
import { PLAZA_MAX } from './city/props';
import { edgeTerrainRatio } from './city/terrain';
import { buildCollision, boxesOverlap, type TownCollision } from './collision';
import { buildRegionLayout, layoutStats } from './regionLayout';
import { EMPTY, FILLER_KINDS, FILLER_STYLES, FILLER_TINT, isSidewalk, nextWaypoint, tilesBetween, validateLayout, type Prop, type TownLayout } from './townLayout';
import { CROSSWALK, DOOR_MAT, DOOR_TILES, FENCE, MESH_FENCE, ROAD, SHUTTER } from './urbanTiles';

const inRect = (x: number, y: number, r: { tileX: number; tileY: number; widthTiles: number; heightTiles: number }) =>
  x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;

const CASES = LAYOUTS.map((l) => ({ ...l, collision: buildCollision(l.layout) }));

/** 충돌 박스가 걸치는 칸 = 막힌 칸 (타일 단위 BFS용, 보수적으로) */
function blockedGrid(layout: TownLayout, collision: TownCollision): boolean[][] {
  const g = Array.from({ length: layout.height }, () => new Array<boolean>(layout.width).fill(false));
  for (const b of collision.boxes) {
    for (let y = Math.floor(b.y); y < Math.ceil(b.y + b.h); y++) {
      for (let x = Math.floor(b.x); x < Math.ceil(b.x + b.w); x++) if (g[y]?.[x] !== undefined) g[y]![x] = true;
    }
  }
  return g;
}

/** 스폰에서 걸어서 닿는 칸 */
function reachable(layout: TownLayout, blocked: boolean[][]): Set<string> {
  const start: [number, number] = [Math.floor(layout.spawn.x / TILE), Math.floor(layout.spawn.y / TILE)];
  const seen = new Set<string>([start.join(',')]);
  const queue = [start];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || blocked[ny]?.[nx] !== false) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

const center = (r: { tileX: number; tileY: number; widthTiles: number; heightTiles: number }) =>
  [r.tileX + r.widthTiles / 2, r.tileY + r.heightTiles / 2] as const;

describe('townLayout (도시형 마을 7곳 공통)', () => {
  it('mapIs128x78CityWithRoadsBlocksAndFillers', () => {
    expect([MAP_TILES_W, MAP_TILES_H]).toEqual([128, 78]);
    expect([MAP_WIDTH, MAP_HEIGHT]).toEqual([6144, 3744]);
    for (const { id, layout } of CASES) {
      expect([layout.width, layout.height], id).toEqual([128, 78]);
      expect(layout.terrain, id).toHaveLength(78);
      expect(layout.terrain.every((row) => row.length === 128), id).toBe(true);
      const s = layoutStats(layout);
      expect(s.roads, id).toBeGreaterThanOrEqual(8);
      expect(s.blocks, id).toBeGreaterThanOrEqual(15);
      expect(s.companies, id).toBe(companiesIn(id).length);
      // 일반 건물은 있지만 건물 전체의 25% 이하 (fillerRatioAtMostQuarter)
      expect(s.fillers, id).toBeGreaterThan(0);
      expect(s.lots, id).toBe(layout.lots.length);
    }
  });

  it('layoutDeterministicForSameSeed', () => {
    const region = REGIONS.find((r) => r.id === 'pangyo')!;
    const companies = companiesIn('pangyo');
    const a = buildRegionLayout(region, companies, region.mapSeed);
    // 같은 지역·회사·시드 → 똑같은 마을 (회사 목록 순서가 바뀌어도)
    expect(buildRegionLayout(region, companies, region.mapSeed)).toEqual(a);
    expect(buildRegionLayout(region, [...companies].reverse(), region.mapSeed)).toEqual(a);
    expect(a).toEqual(layoutOf('pangyo'));
    // 시드가 다르면 지형·도로가 달라진다 (회사 수는 같다)
    const seeds = [1, 2, 3].map((n) => buildRegionLayout(region, companies, region.mapSeed + n));
    const shape = (l: TownLayout) => l.terrain.join('') + JSON.stringify(l.roads);
    expect(new Set([a, ...seeds].map(shape)).size).toBe(4);
    for (const l of seeds) expect(l.buildings).toHaveLength(companies.length);
    // 지역마다 마을이 다르다
    expect(shape(layoutOf('pangyo'))).not.toBe(shape(layoutOf('giheung')));
  });

  it('everyRegionLayoutValid', () => {
    for (const { id, layout, map, collision } of CASES) {
      // 배치 규칙 (차·건물·문 앞·정류장)
      expect(validateLayout(layout, map).invalid, id).toBe(0);
      // 스폰에서 모든 회사 문 앞과 버스 정류장까지 걸어갈 수 있다
      const blocked = blockedGrid(layout, collision);
      const seen = reachable(layout, blocked);
      for (const b of layout.buildings) {
        const d = doorTile(b);
        expect(seen.has(`${d.tileX},${d.tileY + 1}`), `${id} door of ${b.companyId}`).toBe(true);
      }
      const stand = [Math.floor(layout.busStop.stand.x / TILE), Math.floor(layout.busStop.stand.y / TILE)];
      expect(seen.has(stand.join(',')), `${id} bus stand`).toBe(true);
      // 스폰은 막히지 않은 칸
      expect(blocked[Math.floor(layout.spawn.y / TILE)]![Math.floor(layout.spawn.x / TILE)], id).toBe(false);
    }
  });

  it('playableAreaIsNotRectangle', () => {
    for (const { id, layout } of CASES) {
      // 바깥 6칸 띠의 30% 이상이 물·숲·언덕 (반듯한 사각형 맵이 아니다)
      expect(edgeTerrainRatio(layout.terrain, 6), id).toBeGreaterThanOrEqual(0.3);
      // 땅이 시작하는 열이 행마다 들쭉날쭉하다
      const firstLand = layout.terrain.map((row) => row.search(/[.s]/)).filter((x) => x >= 0);
      expect(new Set(firstLand).size, id).toBeGreaterThanOrEqual(3);
      // 맨 바깥 테두리는 모두 막힌 지형
      const ring = [...layout.terrain[0]!, ...layout.terrain[77]!, ...layout.terrain.map((r) => r[0]! + r[127]!).join('')];
      expect(ring.every((c) => c !== '.' && c !== 's'), id).toBe(true);
    }
  });

  it('buildingDensityMeetsThreshold', () => {
    for (const { id, layout } of CASES) {
      // 도로·인도 표본 200곳 중 90% 이상에서 화면(20×12칸)에 채운 필지(건물·공원·주차장·작은 광장) 4개 이상
      const d = buildingDensity(layout, 200);
      expect(d.samples).toBe(200);
      expect(d.ratio, id).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('fillerRatioAtMostQuarter', () => {
    for (const { id, layout } of CASES) {
      const s = layoutStats(layout);
      expect(s.fillerRatio, id).toBeLessThanOrEqual(0.25);
      expect(s.fillerRatio, id).toBeCloseTo(s.fillers / (s.companies + s.fillers));
      // 길가 줄의 일반 건물은 블록 모서리(줄의 양 끝)에만
      for (const lot of layout.lots.filter((l) => l.kind === 'filler' && l.street)) {
        const block = layout.blocks.find((r) => inRect(lot.rect.tileX, lot.rect.tileY, r))!;
        const left = lot.rect.tileX === block.tileX + 1;
        const right = lot.rect.tileX + lot.rect.widthTiles - 1 >= block.tileX + block.widthTiles - 2;
        expect(left || right, `${id} street filler at ${lot.rect.tileX},${lot.rect.tileY}`).toBe(true);
      }
      // 나머지 빈 필지는 공원·주차장·작은 광장
      const open = layout.lots.filter((l) => l.kind === 'park' || l.kind === 'parking' || l.kind === 'square');
      expect(open.length, id).toBeGreaterThan(0);
      for (const l of layout.lots) expect(['company', 'filler', 'park', 'parking', 'square']).toContain(l.kind);
    }
  });

  it('everyBuildingDoorFacesSidewalk', () => {
    for (const { id, layout, map, collision } of CASES) {
      const blocked = blockedGrid(layout, collision);
      for (const b of layout.buildings) {
        const d = doorTile(b);
        // 문은 맨 아랫줄, 문 앞 칸은 막히지 않은 인도 + 문 매트
        expect(d.tileY, `${id} ${b.companyId}`).toBe(b.tileY + b.heightTiles - 1);
        expect(isSidewalk(map, d.tileX, d.tileY + 1), `${id} ${b.companyId} front`).toBe(true);
        expect(blocked[d.tileY + 1]![d.tileX], `${id} ${b.companyId} front blocked`).toBe(false);
        expect(map.layers.deco[d.tileY + 1]![d.tileX], `${id} ${b.companyId} mat`).toBe(DOOR_MAT);
      }
      // 길가 필지 회사는 문 앞이 블록 둘레 인도 (도로 바로 옆)
      const street = layout.lots.filter((l) => l.kind === 'company' && l.street);
      // 큰 블록 지역은 골목 줄이 많아 길가 회사 비율이 낮다 (35% 이상). 6-C에서 회사가 늘어 판교는 길가 필지가 꽉 차고
      // (남은 길가 칸은 건물이 안 들어가는 3~6칸 주차장·광장) 나머지는 골목 줄로 간다: 판교 20/55
      expect(street.length, id).toBeGreaterThanOrEqual(layout.buildings.length * 0.35);
      for (const lot of street) {
        const b = layout.buildings.find((x) => x.companyId === lot.companyId)!;
        const front = doorTile(b).tileY + 1;
        const block = layout.blocks.find((r) => inRect(b.tileX, b.tileY, r))!;
        expect(front, `${id} ${b.companyId}`).toBe(block.tileY + block.heightTiles - 1);
      }
    }
  });

  it('companiesOfSameDomainClustered', () => {
    for (const { id, layout } of CASES) {
      const pts = layout.buildings.map((b) => ({ domain: b.domain, c: center(b) }));
      const dist = (a: (typeof pts)[0], b: (typeof pts)[0]) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]);
      // 같은 분야 가장 가까운 회사까지 평균 거리 < 전체 회사 쌍 평균 거리 × 0.6
      const same = pts
        .map((p) => Math.min(...pts.filter((q) => q !== p && q.domain === p.domain).map((q) => dist(p, q))))
        .filter(Number.isFinite);
      const pairs = pts.flatMap((p, i) => pts.slice(i + 1).map((q) => dist(p, q)));
      const meanSame = same.reduce((a, b) => a + b, 0) / same.length;
      const meanAll = pairs.reduce((a, b) => a + b, 0) / pairs.length;
      expect(meanSame, id).toBeLessThan(meanAll * 0.6);
      // 동네(분야 무리)가 회사 전부를 덮고, 이름은 "… 골목/거리/단지"
      expect(layout.neighborhoods.flatMap((n) => n.companyIds).sort(), id).toEqual(layout.buildings.map((b) => b.companyId).sort());
      for (const n of layout.neighborhoods) expect(n.label, id).toMatch(/ (\d+)?(골목|거리|단지)$/);
      for (const n of layout.neighborhoods) {
        expect(layout.labels.some((l) => l.kind === 'district' && l.text === n.label), `${id} ${n.label} label`).toBe(true);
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
      expect(layout.buildings.map((b) => b.companyId).sort(), id).toEqual(here.map((c) => c.id).sort());
    }
  });

  it('layoutBuildingsDoNotOverlap', () => {
    for (const { id, layout } of CASES) {
      const cells = new Map<string, string>();
      for (const b of [...layout.buildings.map((x) => ({ ...x, name: x.companyId })), ...layout.fillers.map((f) => ({ ...f, name: f.kind }))]) {
        for (let y = b.tileY; y < b.tileY + b.heightTiles; y++) {
          for (let x = b.tileX; x < b.tileX + b.widthTiles; x++) {
            expect(cells.get(`${x},${y}`), `${id} ${b.name} overlaps at ${x},${y}`).toBeUndefined();
            expect(layout.terrain[y]![x], `${id} ${b.name} off land at ${x},${y}`).toBe('.');
            cells.set(`${x},${y}`, b.name);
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

  it('fillerBuildingsHaveNoDoorEntryOrSign', () => {
    for (const { id, layout, map, collision } of CASES) {
      expect(layout.fillers.length, id).toBeGreaterThan(0);
      // 충돌은 회사 건물과 같은 외곽 전체, 종류는 filler_building
      expect(collision.kinds.filler_building, id).toBe(layout.fillers.length);
      for (const f of layout.fillers) {
        // 문 매트가 없고(진입 불가), 회사 건물 목록에도 없다 (문 판정·이름표 대상이 아님)
        const d = doorTile(f);
        expect(map.layers.deco[d.tileY + 1]?.[d.tileX], `${id} filler mat`).not.toBe(DOOR_MAT);
        expect(layout.buildings.some((b) => b.tileX === f.tileX && b.tileY === f.tileY), id).toBe(false);
        expect(FILLER_KINDS).toContain(f.kind);
      }
      // 이름표는 동네·마을·정류장뿐 (일반 건물 이름표 없음)
      expect(layout.labels.every((l) => ['district', 'town', 'bus', 'direction'].includes(l.kind)), id).toBe(true);
    }
  });

  it('everyBuildingWithDoorTileIsACompany', () => {
    for (const { id, layout, map } of CASES) {
      const doors = new Set(layout.buildings.map((b) => {
        const d = doorTile(b);
        return `${d.tileX},${d.tileY}`;
      }));
      let seen = 0;
      // 맵 전체에서 문 타일이 있는 칸은 모두 회사 건물의 문 자리 (문 = 들어갈 수 있다)
      for (const name of ['ground', 'deco', 'objects', 'detail', 'above'] as const) {
        map.layers[name].forEach((row, y) =>
          row.forEach((t, x) => {
            if (!DOOR_TILES.includes(t)) return;
            seen++;
            expect(doors.has(`${x},${y}`), `${id} door tile ${t} at ${x},${y} (${name})`).toBe(true);
          }),
        );
      }
      expect(seen, id).toBe(layout.buildings.length);
    }
  });

  it('fillerBuildingsHaveNoDoorTile', () => {
    for (const kind of FILLER_KINDS) {
      expect(FILLER_STYLES[kind].door, kind).toBeNull();
      expect(FILLER_TINT[kind], kind).toBeLessThan(0xffffff);
    }
    let warehouses = 0;
    for (const { id, layout, map } of CASES) {
      for (const f of layout.fillers) {
        for (let y = f.tileY; y < f.tileY + f.heightTiles; y++) {
          for (let x = f.tileX; x < f.tileX + f.widthTiles; x++) {
            for (const name of ['objects', 'detail', 'above'] as const) {
              expect(DOOR_TILES, `${id} filler ${f.kind} ${x},${y}`).not.toContain(map.layers[name][y]![x]);
            }
          }
        }
        // 창고는 입구 자리에 닫힌 셔터, 아파트·주택은 벽
        const d = doorTile(f);
        const entrance = map.layers.objects[d.tileY]![d.tileX]!;
        if (f.kind === 'warehouse' && f.widthTiles >= 3) {
          warehouses++;
          expect(SHUTTER, `${id} warehouse`).toContain(entrance);
        } else {
          expect(SHUTTER, `${id} ${f.kind}`).not.toContain(entrance);
        }
      }
    }
    expect(warehouses).toBeGreaterThan(0);
  });

  it('everyCompanyBuildingHasSignLabel', () => {
    for (const { id, layout } of CASES) {
      const { byId, missing } = matchBuildingsToCompanies(layout.buildings, COMPANIES);
      expect(missing, id).toEqual([]);
      const signs = buildingSigns(layout.buildings, byId);
      // 회사 건물마다 간판 1개, 이름은 카탈로그 회사명 ("준비 중" 없음)
      expect(signs.map((s) => s.companyId), id).toEqual(layout.buildings.map((b) => b.companyId));
      for (const s of signs) {
        expect(s.name, `${id} ${s.companyId}`).toBe(byId.get(s.companyId)!.name);
        expect(s.name).not.toBe(NOT_READY_LABEL);
      }
      // 일반 건물은 회사가 아니라 간판 대상이 아니다 (간판 없는 건물 = 일반 건물)
      const signed = new Set(layout.buildings.map((b) => `${b.tileX},${b.tileY}`));
      for (const f of layout.fillers) expect(signed.has(`${f.tileX},${f.tileY}`), id).toBe(false);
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

  it('plazaAtMostTwentyByFourteenWithBusStopAtEntrance', () => {
    for (const { id, layout, map } of CASES) {
      const p = layout.plaza;
      expect(p.widthTiles, id).toBeLessThanOrEqual(PLAZA_MAX.w);
      expect(p.heightTiles, id).toBeLessThanOrEqual(PLAZA_MAX.h);
      // 스폰은 광장 안
      expect(inRect(Math.floor(layout.spawn.x / TILE), Math.floor(layout.spawn.y / TILE), p), id).toBe(true);
      // 정류장 표지판은 광장 입구(아래 줄 가운데 근처), 서는 자리는 그 앞 인도
      const [bx, by] = layout.busStop.tile;
      expect(by, id).toBe(p.tileY + p.heightTiles - 1);
      expect(Math.abs(bx - (p.tileX + p.widthTiles / 2)), id).toBeLessThanOrEqual(4);
      const stand = [Math.floor(layout.busStop.stand.x / TILE), Math.floor(layout.busStop.stand.y / TILE)] as const;
      expect(stand, id).toEqual([bx, by + 1]);
      expect(isSidewalk(map, stand[0], stand[1]), id).toBe(true);
      // 정류장 이름표 강조 (🚌 + E)
      expect(layout.labels.find((l) => l.kind === 'bus')?.text, id).toMatch(/🚌.*버스 정류장/);
      expect(layout.props.some((pr) => pr.name === 'busstop' && pr.x === bx && pr.y === by), id).toBe(true);
    }
  });

  it('findNeighborhoodAtMapsLotToCompanyCluster', () => {
    const layout = layoutOf('pangyo');
    for (const n of layout.neighborhoods) {
      for (const companyId of n.companyIds) {
        const b = layout.buildings.find((x) => x.companyId === companyId)!;
        const hit = findNeighborhoodAt(layout, (b.tileX + 0.5) * TILE, (b.tileY + b.heightTiles + 0.5) * TILE);
        expect(hit, companyId).toMatchObject({ kind: 'neighborhood', neighborhood: { id: n.id } });
      }
    }
    const p = layout.plaza;
    expect(findNeighborhoodAt(layout, (p.tileX + 2) * TILE, (p.tileY + 2) * TILE)).toEqual({ kind: 'plaza', label: '중앙 광장' });
    // 숲 한가운데는 어느 동네도 아니다
    expect(findNeighborhoodAt(layout, TILE / 2, TILE / 2)).toBeNull();
  });

  it('noRectangularDistrictFences', () => {
    // 지구 울타리·출입구는 없다: 울타리 타일은 맵 맨 바깥 테두리에만
    const fenceTiles = new Set<number>([...Object.values(FENCE), ...Object.values(MESH_FENCE)]);
    for (const { id, map } of CASES) {
      for (let y = 1; y < map.height - 1; y++) {
        for (let x = 1; x < map.width - 1; x++) {
          expect(fenceTiles.has(map.layers.objects[y]![x]!), `${id} fence at ${x},${y}`).toBe(false);
        }
      }
    }
  });

  it('npcWaypointsAreOnSidewalk', () => {
    for (const { id, layout, map } of CASES) {
      const walkers = layout.npcRoutes.reduce((sum, r) => sum + r.walkers, 0);
      expect(walkers, id).toBeGreaterThanOrEqual(10);
      expect(walkers, id).toBeLessThanOrEqual(30);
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

  it('streetScreensShowProps', () => {
    // 거리(도로·인도) 화면 85% 이상에서 소품(가로등·나무·벤치·차…)이 2개 이상 보인다.
    // 블록 둘레 인도는 NPC 길이라 비워 두고, 소품은 건물 틈·골목·광장·공원에 둔다
    const viewW = VIEW_WIDTH / TILE; // 20
    const viewH = Math.floor(VIEW_HEIGHT / TILE); // 13
    for (const { id, layout } of CASES) {
      const cells = streetCells(layout).filter((_, i) => i % 11 === 0);
      const ok = cells.filter(([x, y]) => {
        const left = x - viewW / 2;
        const top = y - Math.floor(viewH / 2);
        return layout.props.filter((p) => p.x >= left && p.x < left + viewW && p.y >= top && p.y < top + viewH).length >= 2;
      });
      expect(ok.length / cells.length, id).toBeGreaterThanOrEqual(0.85);
    }
  });

  it('borderIsImpassable', () => {
    for (const { id, layout, collision } of CASES) {
      const covered = (x: number, y: number) => collision.boxes.some((b) => boxesOverlap(b, { x: x + 0.25, y: y + 0.25, w: 0.5, h: 0.5 }));
      for (let x = 0; x < layout.width; x++) {
        expect(covered(x, 0), `${id} top ${x}`).toBe(true);
        expect(covered(x, layout.height - 1), `${id} bottom ${x}`).toBe(true);
      }
      for (let y = 0; y < layout.height; y++) {
        expect(covered(0, y), `${id} left ${y}`).toBe(true);
        expect(covered(layout.width - 1, y), `${id} right ${y}`).toBe(true);
      }
    }
  });

  it('carsOnlyOnParkingSlots', () => {
    for (const { id, layout, map, collision } of CASES) {
      const cars = layout.props.filter((p) => p.kind === 'car');
      const slots = layout.parkingSlots;
      expect(cars.length, id).toBeGreaterThan(5);
      for (const car of cars) {
        expect(slots.some((s) => s.x === car.x && s.y === car.y), `${id} car ${car.x},${car.y}`).toBe(true);
      }
      // 빈 주차 칸에는 P가 보인다 (차가 서 있는 칸은 차가 덮는다)
      for (const s of slots) {
        expect(map.layers.ground[s.y]![s.x], `${id} slot ${s.x},${s.y}`).toBe(ROAD.parking);
      }
      // 주차장 칸은 주차장 필지 안, 가장자리 주차 칸은 세로 대로의 맨 바깥 차선
      const parkingLots = layout.lots.filter((l) => l.kind === 'parking');
      for (const s of slots.filter((x) => x.kind === 'lot')) {
        expect(parkingLots.some((l) => inRect(s.x, s.y, l.rect)), `${id} lot slot ${s.x},${s.y}`).toBe(true);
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
  });

  it('carsNeverOverlapCrosswalkOrLaneCenter', () => {
    const crosswalk = new Set<number>([...Object.values(CROSSWALK.onHorizontalRoad), ...Object.values(CROSSWALK.onVerticalRoad)]);
    for (const { id, layout, map } of CASES) {
      for (const car of layout.props.filter((p) => p.kind === 'car')) {
        for (const y of [car.y - 1, car.y]) {
          expect(crosswalk.has(map.layers.deco[y]![car.x]!), `${id} crosswalk ${car.x},${y}`).toBe(false);
          expect(isSidewalk(map, car.x, y), `${id} sidewalk ${car.x},${y}`).toBe(false);
          expect(layout.roads.filter((r) => inRect(car.x, y, r)).length, `${id} intersection ${car.x},${y}`).toBeLessThanOrEqual(1);
        }
      }
    }
    // 규칙을 어기면 예외: 차로 가운데·횡단보도·인도에 세운 차
    const base = layoutOf('gangnam'); // 간선과 가로 도로가 만나는 지역
    // 간선(4칸 세로)과 그 중간을 가로지르는 도로 한 쌍
    const crosses = (v: (typeof base.roads)[number], r: (typeof base.roads)[number]) =>
      r.widthTiles > r.heightTiles && v.tileX >= r.tileX && v.tileX < r.tileX + r.widthTiles && r.tileY > v.tileY + 10 && r.tileY < v.tileY + v.heightTiles - 2;
    const v = base.roads.find((r) => r.heightTiles > r.widthTiles && r.widthTiles === 4 && base.roads.some((x) => crosses(r, x)))!;
    const h = base.roads.find((r) => crosses(v, r))!;
    const y0 = h.tileY - 8;
    const bad = (x: number, y: number) => {
      const car: Prop = { name: 'car', kind: 'car', x, y, tiles: [400, 427], mode: 'solid' };
      const layout = { ...base, props: [...base.props, car], parkingSlots: [...base.parkingSlots, { x, y, kind: 'curb' as const }] };
      return () => validateLayout(layout);
    };
    expect(bad(v.tileX + 1, y0)).toThrow(/lane center/);
    expect(bad(v.tileX, h.tileY - 1)).toThrow(/crosswalk/);
    expect(bad(v.tileX - 1, y0)).toThrow(/sidewalk/);
    expect(bad(v.tileX, h.tileY + 1)).toThrow(/intersection/);
    // 주차 칸이 아닌 곳
    const strayY = [y0, y0 - 1, y0 - 2].find((y) => !base.parkingSlots.some((p) => p.x === v.tileX && p.y === y))!;
    const stray: Prop = { name: 'car', kind: 'car', x: v.tileX, y: strayY, tiles: [400, 427], mode: 'solid' };
    expect(() => validateLayout({ ...base, props: [...base.props, stray] })).toThrow(/not on parking slot/);
    // 건물이 겹치거나, 도로·물 위에 있거나, 문 앞이 막히면 예외
    const [b0, b1] = base.buildings;
    expect(() => validateLayout({ ...base, buildings: [b0!, { ...b1!, tileX: b0!.tileX, tileY: b0!.tileY }] })).toThrow(/overlaps/);
    expect(() => validateLayout({ ...base, buildings: [{ ...b0!, tileX: v.tileX, tileY: y0 }] })).toThrow(/on road/);
    expect(() => validateLayout({ ...base, buildings: [{ ...b0!, tileX: 0, tileY: 0 }] })).toThrow(/off land/);
    const d = doorTile(b0!);
    const blocker: Prop = { name: 'trash', kind: 'trash', x: d.tileX, y: d.tileY + 1, tiles: [1], mode: 'solid' };
    expect(() => validateLayout({ ...base, props: [...base.props, blocker] })).toThrow(/door front blocked/);
  });
});
