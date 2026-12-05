import { MAP_TILES_H, MAP_TILES_W, TILE, type TileRect } from '../config/world';
import { isBlockingTerrain } from './city/terrain';
import { OBJECT_KINDS, type ObjectKind, type TownLayout } from './townLayout';

/**
 * 충돌 (5-1e): 타일 인덱스 목록이 아니라 "배치 물체 종류"로 박스를 정한다.
 * 규칙: 보이는 물체는 종류별 박스대로 무조건 막히고, 바닥은 무조건 통과. 예외 없음.
 */

/** 타일 단위 박스 (소수 허용: 가로등 기둥 0.5칸) */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CollisionBox extends Box {
  kind: ObjectKind;
}

/** 배치 물체 1개: 종류 + 그려지는 칸 전체(footprint) */
export interface PlacedObject {
  kind: ObjectKind;
  /** 디버그·테스트 메시지용 */
  label: string;
  footprint: TileRect;
}

/** 가로등·표지판 기둥 바닥 크기(칸) */
export const POLE_SIZE = 0.5;

/** 바닥 1×1 (footprint 맨 아래 줄 가운데) */
function baseCell(f: TileRect): Box {
  return { x: f.tileX + (f.widthTiles - 1) / 2, y: f.tileY + f.heightTiles - 1, w: 1, h: 1 };
}

/** 종류별 충돌 박스 (타일 단위). decor는 null */
export function collisionBoxFor(kind: ObjectKind, footprint: TileRect): Box | null {
  const f = footprint;
  switch (kind) {
    case 'building':
    case 'filler_building':
    case 'terrain':
    case 'fence':
    case 'car':
      return { x: f.tileX, y: f.tileY, w: f.widthTiles, h: f.heightTiles };
    case 'tree':
    case 'bench':
    case 'planter':
    case 'trash':
    case 'mailbox':
      return baseCell(f);
    case 'lamp':
    case 'sign':
      return {
        x: f.tileX + f.widthTiles / 2 - POLE_SIZE / 2,
        y: f.tileY + f.heightTiles - POLE_SIZE,
        w: POLE_SIZE,
        h: POLE_SIZE,
      };
    case 'decor':
      return null;
  }
}

/** 막히는 지형(물·숲·언덕)을 행마다 이어진 띠로 (다리 아래 물은 빼고) */
function terrainRuns(layout: TownLayout): PlacedObject[] {
  const onRoad = (x: number, y: number) =>
    layout.roads.some((r) => x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles);
  const out: PlacedObject[] = [];
  layout.terrain.forEach((row, y) => {
    let start = -1;
    for (let x = 0; x <= row.length; x++) {
      const blocking = x < row.length && isBlockingTerrain(row[x]) && !onRoad(x, y);
      if (blocking && start < 0) start = x;
      if (!blocking && start >= 0) {
        out.push({ kind: 'terrain', label: `terrain@${start},${y}`, footprint: { tileX: start, tileY: y, widthTiles: x - start, heightTiles: 1 } });
        start = -1;
      }
    }
  });
  return out;
}

/** 레이아웃의 모든 배치 물체 (회사·일반 건물·지형·소품·분수·맵 테두리 울타리 + 전깃줄은 decor) */
export function placedObjects(layout: TownLayout): PlacedObject[] {
  const W = layout.width;
  const H = layout.height;
  return [
    ...layout.fillers.map((f) => ({
      kind: 'filler_building' as const,
      label: `filler-${f.kind}@${f.tileX},${f.tileY}`,
      footprint: { tileX: f.tileX, tileY: f.tileY, widthTiles: f.widthTiles, heightTiles: f.heightTiles },
    })),
    ...terrainRuns(layout),
    ...layout.buildings.map((b) => ({
      kind: 'building' as const,
      label: b.companyId,
      footprint: { tileX: b.tileX, tileY: b.tileY, widthTiles: b.widthTiles, heightTiles: b.heightTiles },
    })),
    ...layout.props.map((p) => ({
      kind: p.kind,
      label: `${p.name}@${p.x},${p.y}`,
      footprint: { tileX: p.x, tileY: p.y - (p.tiles.length - 1), widthTiles: 1, heightTiles: p.tiles.length },
    })),
    // 머리 위 전깃줄: 장식이라 충돌 없음
    ...layout.wires.map(([x, y]) => ({
      kind: 'decor' as const,
      label: `wire@${x},${y}`,
      footprint: { tileX: x, tileY: y, widthTiles: 1, heightTiles: 1 },
    })),
    ...layout.fountains.map((f, i) => ({ kind: 'fence' as const, label: `fountain${i}`, footprint: f })),
    // 맵 테두리 울타리 4줄
    { kind: 'fence', label: 'border-top', footprint: { tileX: 0, tileY: 0, widthTiles: W, heightTiles: 1 } },
    { kind: 'fence', label: 'border-bottom', footprint: { tileX: 0, tileY: H - 1, widthTiles: W, heightTiles: 1 } },
    { kind: 'fence', label: 'border-left', footprint: { tileX: 0, tileY: 1, widthTiles: 1, heightTiles: H - 2 } },
    { kind: 'fence', label: 'border-right', footprint: { tileX: W - 1, tileY: 1, widthTiles: 1, heightTiles: H - 2 } },
  ];
}

const MERGEABLE: ReadonlySet<ObjectKind> = new Set(['fence', 'terrain']);

/**
 * 붙어 있는 박스를 합친다 (같은 종류만): 먼저 같은 줄·같은 높이로 가로 이음, 다음 같은 열·같은 폭으로 세로 이음.
 * 합쳐도 덮는 영역은 그대로다.
 */
export function mergeAdjacentBoxes(boxes: readonly CollisionBox[]): CollisionBox[] {
  const run = (list: CollisionBox[], horizontal: boolean): CollisionBox[] => {
    const sorted = [...list].sort((a, b) =>
      horizontal
        ? a.kind.localeCompare(b.kind) || a.y - b.y || a.h - b.h || a.x - b.x
        : a.kind.localeCompare(b.kind) || a.x - b.x || a.w - b.w || a.y - b.y,
    );
    const out: CollisionBox[] = [];
    for (const box of sorted) {
      const last = out[out.length - 1];
      if (last && last.kind === box.kind) {
        if (horizontal && last.y === box.y && last.h === box.h && last.x + last.w === box.x) {
          last.w += box.w;
          continue;
        }
        if (!horizontal && last.x === box.x && last.w === box.w && last.y + last.h === box.y) {
          last.h += box.h;
          continue;
        }
      }
      out.push({ ...box });
    }
    return out;
  };
  return run(run([...boxes], true), false);
}

export interface TownCollision {
  /** 합친 뒤 박스 (타일 단위) */
  boxes: CollisionBox[];
  /** 합치기 전 박스 수 */
  raw: number;
  kinds: Record<ObjectKind, number>;
}

/** 레이아웃 전체 충돌 박스. 울타리·벽만 합친다 */
export function buildCollision(layout: TownLayout): TownCollision {
  const kinds = Object.fromEntries(OBJECT_KINDS.map((k) => [k, 0])) as Record<ObjectKind, number>;
  const mergeable: CollisionBox[] = [];
  const rest: CollisionBox[] = [];
  for (const o of placedObjects(layout)) {
    const box = collisionBoxFor(o.kind, o.footprint);
    if (!box) continue;
    kinds[o.kind]++;
    (MERGEABLE.has(o.kind) ? mergeable : rest).push({ ...box, kind: o.kind });
  }
  const merged = mergeAdjacentBoxes(mergeable);
  return { boxes: [...rest, ...merged], raw: rest.length + mergeable.length, kinds };
}

/** 타일 박스 → 화면 px */
export function boxToPixels(b: Box): Box {
  return { x: b.x * TILE, y: b.y * TILE, w: b.w * TILE, h: b.h * TILE };
}

// ===== 발 박스 =====

/** 캐릭터 프레임(논리 px)과 발 박스. 화면에서는 ×3 → 30×18 */
export const CHARACTER_FRAME = { w: 16, h: 20 } as const;
export const FOOT = { w: 10, h: 6 } as const;
/** Arcade body.setOffset 값 (프레임 기준, 가로 가운데·몸 하단 정렬) */
export const FOOT_OFFSET = { x: (CHARACTER_FRAME.w - FOOT.w) / 2, y: CHARACTER_FRAME.h - FOOT.h } as const;

/** 스프라이트 중심(px) → 발 박스(px). scale은 화면 배율 */
export function footRectAt(x: number, y: number, scale: number): Box {
  return {
    x: x - (CHARACTER_FRAME.w / 2 - FOOT_OFFSET.x) * scale,
    y: y - (CHARACTER_FRAME.h / 2 - FOOT_OFFSET.y) * scale,
    w: FOOT.w * scale,
    h: FOOT.h * scale,
  };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** 맵 크기 (테스트·BFS용) */
export const MAP_PX = { w: MAP_TILES_W * TILE, h: MAP_TILES_H * TILE } as const;
