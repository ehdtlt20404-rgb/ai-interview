import { describe, expect, it } from 'vitest';

import { LAYOUTS } from '../../test/regionLayouts';
import { DOOR_RADIUS, TILE, TILE_SCALE } from '../config/world';
import { findNearbyDoor } from '../logic/doors';
import { doorOf, doorTile } from '../logic/geometry';
import { getSpawnPoint } from '../logic/spawn';
import {
  CHARACTER_FRAME,
  FOOT,
  FOOT_OFFSET,
  MAP_PX,
  POLE_SIZE,
  boxToPixels,
  buildCollision,
  boxesOverlap,
  collisionBoxFor,
  footRectAt,
  mergeAdjacentBoxes,
  placedObjects,
  type Box,
  type CollisionBox,
} from './collision';
import { EMPTY, tilesBetween, validateLayout } from './townLayout';
import { CROSSWALK } from './urbanTiles';

/** 지역 마을 7곳: 레이아웃·그림·물체·충돌 박스 */
const CASES = LAYOUTS.map(({ id, layout, map }) => {
  const collision = buildCollision(layout);
  return { id, layout, map, objects: placedObjects(layout), collision, pixelBoxes: collision.boxes.map(boxToPixels) };
});

const within = (inner: Box, outer: Box) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
const CELL_SIZE = 6;
const tileBox = (x: number, y: number): Box => ({ x, y, w: 1, h: 1 });

/**
 * 발 박스(30×18px)로 BFS. 6px 격자 (박스 경계는 12px 배수, 발은 5×3칸).
 * 반환: 발 박스 왼쪽 위 칸이 도달 가능한지 + 놓을 수 있는지
 */
function footReachability(pixelBoxes: readonly Box[], startFoot: Box) {
  const CELL = CELL_SIZE;
  const W = Math.floor(MAP_PX.w / CELL);
  const H = Math.floor(MAP_PX.h / CELL);
  const blocked = new Uint8Array(W * H);
  for (const b of pixelBoxes) {
    for (let y = Math.floor(b.y / CELL); y < Math.ceil((b.y + b.h) / CELL); y++) {
      for (let x = Math.floor(b.x / CELL); x < Math.ceil((b.x + b.w) / CELL); x++) blocked[y * W + x] = 1;
    }
  }
  // 2차원 누적합으로 발 영역 검사
  const sum = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      sum[(y + 1) * (W + 1) + x + 1] = blocked[y * W + x]! + sum[y * (W + 1) + x + 1]! + sum[(y + 1) * (W + 1) + x]! - sum[y * (W + 1) + x]!;
    }
  }
  const fw = FOOT.w * TILE_SCALE / CELL;
  const fh = FOOT.h * TILE_SCALE / CELL;
  const fits = (x: number, y: number) =>
    x >= 0 && y >= 0 && x + fw <= W && y + fh <= H &&
    sum[(y + fh) * (W + 1) + x + fw]! - sum[y * (W + 1) + x + fw]! - sum[(y + fh) * (W + 1) + x]! + sum[y * (W + 1) + x]! === 0;
  const seen = new Uint8Array(W * H);
  const sx = Math.floor(startFoot.x / CELL);
  const sy = Math.floor(startFoot.y / CELL);
  expect(fits(sx, sy), 'start foot is free').toBe(true);
  const queue = [sy * W + sx];
  seen[sy * W + sx] = 1;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i]!;
    const x = c % W;
    const y = (c - x) / W;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      if (fits(nx, ny) && !seen[ny * W + nx]) {
        seen[ny * W + nx] = 1;
        queue.push(ny * W + nx);
      }
    }
  }
  return { reached: (px: number, py: number) => seen[Math.floor(py / CELL) * W + Math.floor(px / CELL)] === 1, CELL };
}

/** 발 박스가 지역 마을의 스폰에서 출발해 닿는 자리 */
function reachFromSpawn(c: (typeof CASES)[number]) {
  const start = footRectAt(c.layout.spawn.x, c.layout.spawn.y, TILE_SCALE);
  return footReachability(c.pixelBoxes, {
    x: Math.floor(start.x / CELL_SIZE) * CELL_SIZE,
    y: Math.floor(start.y / CELL_SIZE) * CELL_SIZE,
    w: start.w,
    h: start.h,
  });
}

/** 문 앞 칸 맨 윗줄에 발을 붙인 자리 중 하나라도 도달 가능한가 */
function doorReached(reached: (x: number, y: number) => boolean, tileX: number, frontY: number): boolean {
  const y = frontY * TILE;
  const xs = Array.from({ length: (TILE - FOOT.w * TILE_SCALE) / CELL_SIZE + 1 }, (_, i) => tileX * TILE + i * CELL_SIZE);
  return xs.some((x) => reached(x, y));
}

describe('collision (지역 마을 7곳)', () => {
  it('everyPlacedObjectExceptDecorHasCollisionBox', () => {
    for (const { id, map, objects, collision } of CASES) {
      expect(objects.length, id).toBeGreaterThan(100);
      for (const o of objects.filter((x) => x.kind !== 'decor')) {
        const box = collisionBoxFor(o.kind, o.footprint);
        expect(box, o.label).not.toBeNull();
        // 박스는 그려지는 칸 안에 있다
        const f = { x: o.footprint.tileX, y: o.footprint.tileY, w: o.footprint.widthTiles, h: o.footprint.heightTiles };
        expect(within(box!, f), o.label).toBe(true);
        // 합친 뒤에도 어떤 박스든 이 물체 박스를 덮는다 (보이는 물체 = 막힘)
        expect(collision.boxes.some((b) => within(box!, b)), `${id} ${o.label}`).toBe(true);
      }
      // objects 레이어(문 포함)에 그려진 칸은 모두 어떤 물체의 칸이다 → 종류 없는 그림이 없다
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (map.layers.objects[y]![x] === EMPTY) continue;
          const owner = objects.find((o) =>
            within(tileBox(x, y), { x: o.footprint.tileX, y: o.footprint.tileY, w: o.footprint.widthTiles, h: o.footprint.heightTiles }),
          );
          expect(owner, `${id} objects tile ${x},${y}`).toBeDefined();
          expect(owner!.kind, `${id} objects tile ${x},${y}`).not.toBe('decor');
        }
      }
    }
    // 종류별 박스 규칙: 가로등·표지판 기둥 0.5, 벤치·화분·쓰레기통·우체통 1×1, 차 차체 전체
    const pole = collisionBoxFor('lamp', { tileX: 3, tileY: 4, widthTiles: 1, heightTiles: 2 });
    expect(pole).toEqual({ x: 3.25, y: 5.5, w: POLE_SIZE, h: POLE_SIZE });
    expect(collisionBoxFor('sign', { tileX: 3, tileY: 4, widthTiles: 1, heightTiles: 2 })).toEqual(pole);
    for (const kind of ['bench', 'planter', 'trash', 'mailbox'] as const) {
      expect(collisionBoxFor(kind, { tileX: 7, tileY: 2, widthTiles: 1, heightTiles: 1 }), kind).toEqual({ x: 7, y: 2, w: 1, h: 1 });
    }
    expect(collisionBoxFor('car', { tileX: 5, tileY: 1, widthTiles: 1, heightTiles: 2 })).toEqual({ x: 5, y: 1, w: 1, h: 2 });
  });

  it('decorHasNoCollisionBox', () => {
    const crosswalkTiles = new Set<number>([...Object.values(CROSSWALK.onHorizontalRoad), ...Object.values(CROSSWALK.onVerticalRoad)]);
    for (const { id, map, objects, collision } of CASES) {
      // 장식(머리 위 전깃줄)은 충돌 박스가 없다 (도시형 마을에는 기본으로 없어서 직접 하나 넣어 본다)
      expect(collisionBoxFor('decor', { tileX: 3, tileY: 3, widthTiles: 1, heightTiles: 1 })).toBeNull();
      for (const o of objects.filter((x) => x.kind === 'decor')) {
        expect(collisionBoxFor(o.kind, o.footprint), o.label).toBeNull();
        // 장식(입구 전깃줄)은 머리 위(above)에 그려지고 그 칸 objects는 비어 있다 → 밑으로 지나간다
        expect(map.layers.above[o.footprint.tileY]![o.footprint.tileX], o.label).not.toBe(EMPTY);
        expect(map.layers.objects[o.footprint.tileY]![o.footprint.tileX], o.label).toBe(EMPTY);
      }
      expect(collision.kinds.decor).toBe(0);
      // 횡단보도는 바닥 → 어떤 박스와도 겹치지 않는다
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (!crosswalkTiles.has(map.layers.deco[y]![x]!)) continue;
          expect(collision.boxes.some((b) => boxesOverlap(b, tileBox(x, y))), `${id} crosswalk ${x},${y}`).toBe(false);
        }
      }
    }
  });

  it('treeCollidesOnlyAtTrunk', () => {
    for (const { id, layout, map, collision } of CASES) {
      const trees = layout.props.filter((p) => p.kind === 'tree');
      expect(trees.length, id).toBeGreaterThan(0);
      for (const t of trees) {
        // 잎(위 칸)은 above → 캐릭터 위에 그려지고 통과
        expect(map.layers.above[t.y - 1]![t.x], `${id} ${t.x},${t.y} leaves`).not.toBe(EMPTY);
        expect(collision.boxes.some((b) => boxesOverlap(b, tileBox(t.x, t.y - 1))), `${id} ${t.x},${t.y} leaves`).toBe(false);
        // 밑동 1칸만 막힌다
        expect(collision.boxes.some((b) => within(tileBox(t.x, t.y), b)), `${id} ${t.x},${t.y} trunk`).toBe(true);
      }
    }
    expect(collisionBoxFor('tree', { tileX: 2, tileY: 3, widthTiles: 1, heightTiles: 2 })).toEqual({ x: 2, y: 4, w: 1, h: 1 });
  });

  it('buildingLeavesDoorApproachOpen', () => {
    for (const { id, layout, collision } of CASES) {
      for (const b of layout.buildings) {
        const d = doorTile(b);
        // 문 칸은 막힌다 (들어가는 건 문 앞에서 E)
        expect(collision.boxes.some((x) => within(tileBox(d.tileX, d.tileY), x)), `${id} ${b.companyId} door blocked`).toBe(true);
        // 문 앞 1칸은 열려 있다
        expect(collision.boxes.some((x) => boxesOverlap(x, tileBox(d.tileX, d.tileY + 1))), `${id} ${b.companyId} approach`).toBe(false);
        // 문 앞 칸 맨 위에 발을 붙이고 서면 진입 반경 안
        const door = doorOf(b);
        const footTopFromCenter = (FOOT_OFFSET.y - CHARACTER_FRAME.h / 2) * TILE_SCALE; // 12
        const standing = { x: door.x, y: (d.tileY + 1) * TILE - footTopFromCenter };
        const foot = footRectAt(standing.x, standing.y, TILE_SCALE);
        expect(foot.y).toBe((d.tileY + 1) * TILE);
        expect(findNearbyDoor(standing, [door], DOOR_RADIUS)?.companyId).toBe(b.companyId);
      }
    }
  });

  it('mergesAdjacentFenceBoxes', () => {
    const fence = (x: number, y: number): CollisionBox => ({ x, y, w: 1, h: 1, kind: 'fence' });
    // 가로 3칸 → 1개, 세로 2칸 → 1개, 떨어진 칸은 그대로, 다른 종류는 안 합침
    const merged = mergeAdjacentBoxes([
      fence(0, 0), fence(1, 0), fence(2, 0),
      fence(10, 0), fence(10, 1),
      fence(20, 5),
      { x: 21, y: 5, w: 1, h: 1, kind: 'bench' },
    ]);
    expect(merged).toHaveLength(4);
    expect(merged).toContainEqual({ x: 0, y: 0, w: 3, h: 1, kind: 'fence' });
    expect(merged).toContainEqual({ x: 10, y: 0, w: 1, h: 2, kind: 'fence' });
    expect(merged).toContainEqual({ x: 20, y: 5, w: 1, h: 1, kind: 'fence' });
    // 실제 마을: 바디 수가 크게 줄고, 덮는 넓이는 같다
    const area = (list: readonly Box[]) => list.reduce((s, b) => s + b.w * b.h, 0);
    // 실제 마을: 지형(물·숲·언덕) 띠도 합쳐진다 (행 띠 → 세로로 이어 붙임)
    const { objects, collision } = CASES[0]!;
    const terrainObjects = objects.filter((o) => o.kind === 'terrain').map((o) => collisionBoxFor(o.kind, o.footprint)!);
    const terrainMerged = collision.boxes.filter((b) => b.kind === 'terrain');
    expect(terrainMerged.length).toBeLessThan(terrainObjects.length);
    expect(area(terrainMerged)).toBe(area(terrainObjects));
    expect(collision.raw).toBeGreaterThan(collision.boxes.length);
  });

  it('everyDoorReachableWithFootHitbox', () => {
    for (const c of CASES) {
      const { reached, CELL } = reachFromSpawn(c);
      for (const b of c.layout.buildings) {
        const d = doorTile(b);
        expect(doorReached(reached, d.tileX, d.tileY + 1), `${c.id} ${b.companyId} door`).toBe(true);
      }
      // 복귀 스폰도 모두 광장과 이어져 있다
      for (const b of c.layout.buildings) {
        const s = getSpawnPoint(b.companyId, c.layout);
        const foot = footRectAt(s.x, s.y, TILE_SCALE);
        expect(c.pixelBoxes.some((p) => boxesOverlap(p, foot)), `${c.id} ${b.companyId} spawn`).toBe(false);
        expect(reached(Math.floor(foot.x / CELL) * CELL, Math.floor(foot.y / CELL) * CELL), `${c.id} ${b.companyId} spawn`).toBe(true);
      }
    }
  });

  it('everyRegionLayoutValid', () => {
    expect(CASES).toHaveLength(7);
    for (const c of CASES) {
      // 5-1f 규칙 그대로: 차·건물·출입구·정류장
      expect(validateLayout(c.layout, c.map).invalid, c.id).toBe(0);
      // BFS: 스폰 → 모든 문 + 버스 정류장 앞
      const { reached } = reachFromSpawn(c);
      const unreached = c.layout.buildings.filter((b) => {
        const d = doorTile(b);
        return !doorReached(reached, d.tileX, d.tileY + 1);
      });
      expect(unreached.map((b) => b.companyId), c.id).toEqual([]);
      const [bx, by] = c.layout.busStop.tile;
      expect(doorReached(reached, bx, by + 1), `${c.id} bus stop`).toBe(true);
      expect(findNearbyDoor(c.layout.busStop.stand, [], DOOR_RADIUS)).toBeNull();
    }
  });

  it('noCollisionBoxOverlapsRoadOrSidewalkPath', () => {
    for (const { id, layout, collision } of CASES) {
      // 길: 지구 둘레 인도(NPC 경로), 횡단보도·교차로, 문 앞 칸
      const path: Array<[number, number, string]> = [];
      for (const route of layout.npcRoutes) {
        route.points.forEach((p, i) => {
          const next = route.points[(i + 1) % route.points.length]!;
          if (!route.closed && i === route.points.length - 1) return;
          for (const [x, y] of tilesBetween(p, next)) path.push([x, y, 'sidewalk']);
        });
      }
      const vertical = layout.roads.filter((r) => r.heightTiles > r.widthTiles);
      const horizontal = layout.roads.filter((r) => r.widthTiles > r.heightTiles);
      for (const v of vertical) {
        // 실제로 만나는 도로끼리만 (도로망은 구간마다 끊긴다)
        for (const h of horizontal.filter((r) => boxesOverlap({ x: r.tileX, y: r.tileY, w: r.widthTiles, h: r.heightTiles }, { x: v.tileX, y: v.tileY, w: v.widthTiles, h: v.heightTiles }))) {
          for (let y = h.tileY - 1; y <= h.tileY + h.heightTiles; y++) {
            for (let x = v.tileX; x < v.tileX + v.widthTiles; x++) path.push([x, y, 'crossing']);
          }
          for (let y = h.tileY; y < h.tileY + h.heightTiles; y++) {
            for (let x = v.tileX - 1; x <= v.tileX + v.widthTiles; x++) path.push([x, y, 'crossing']);
          }
        }
      }
      for (const b of layout.buildings) {
        const d = doorTile(b);
        path.push([d.tileX, d.tileY + 1, 'door front']);
      }
      expect(path.length, id).toBeGreaterThan(500);
      for (const [x, y, what] of path) {
        const hit = collision.boxes.find((b) => boxesOverlap(b, tileBox(x, y)));
        expect(hit, `${id} ${what} ${x},${y} blocked by ${hit?.kind}`).toBeUndefined();
      }
    }
  });

  it('spawnFootIsFree', () => {
    for (const { id, layout, pixelBoxes } of CASES) {
      const foot = footRectAt(layout.spawn.x, layout.spawn.y, TILE_SCALE);
      expect([foot.w, foot.h]).toEqual([30, 18]);
      // 발 박스는 몸 하단에 붙는다 (스프라이트 60px, 중심에서 아래로 30)
      expect(foot.y + foot.h).toBe(layout.spawn.y + 30);
      expect(pixelBoxes.some((p) => boxesOverlap(p, foot)), id).toBe(false);
    }
  });
});
