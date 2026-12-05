import type { TileRect } from '../../config/world';
import type { RegionPreset } from './presets';
import { mulberry32, type Rand } from './random';
import type { Terrain, TerrainMask } from './terrain';

/** 대로 4차선, 보조도로 2차선 */
export const ARTERIAL_WIDTH = 4;
export const STREET_WIDTH = 2;
/** 이보다 짧게 남은 도로 조각은 버린다 */
const MIN_ROAD_RUN = 5;

export type Axis = 'vertical' | 'horizontal';

/** 도로 한 줄 (세로면 pos = x, 가로면 pos = y) */
export interface RoadLine {
  axis: Axis;
  pos: number;
  width: number;
  arterial: boolean;
  /** 하천을 건너는 다리 */
  bridge: boolean;
}

/** 격자 칸 경계: 세로 도로 사이 x 구간, 가로 도로 사이 y 구간 (양 끝은 땅 끝) */
export interface Span {
  start: number;
  end: number;
}

export interface RoadNetwork {
  lines: readonly RoadLine[];
  /** 그리는 도로 사각형 (땅에서만, 합친 블록 사이 구간은 빠짐) */
  roads: readonly TileRect[];
  /** 블록 열(세로 도로 사이)·행(가로 도로 사이) */
  columns: readonly Span[];
  rows: readonly Span[];
  /** 합쳐진 블록 칸 쌍: 'c,r|c2,r2' */
  merged: ReadonlySet<string>;
}

/**
 * 구간 [lo, hi]를 블록 크기 gmin~gmax로 나누고 그 사이에 폭 roadW 도로를 낸다 → 도로 시작 위치들.
 * 블록 크기는 불균일 (시드)
 */
function splitSpan(rand: Rand, lo: number, hi: number, roadW: number, gmin: number, gmax: number): number[] {
  const len = hi - lo + 1;
  if (len < gmin * 2 + roadW) return [];
  let n = Math.max(1, Math.ceil((len + roadW) / (gmax + roadW)));
  while (n * gmin + (n - 1) * roadW > len) n--;
  if (n <= 1) return [];
  const sizes = new Array<number>(n).fill(gmin);
  let extra = len - (n * gmin + (n - 1) * roadW);
  // 남은 칸을 무작위 블록에 나눠 준다 (gmax를 넘지 않게, 다 차면 아무 블록에)
  let guard = 0;
  while (extra > 0 && guard++ < 10000) {
    const i = Math.floor(rand() * n);
    if (sizes[i]! < gmax || guard > 5000) {
      sizes[i]!++;
      extra--;
    }
  }
  const out: number[] = [];
  let at = lo;
  for (let i = 0; i < n - 1; i++) {
    at += sizes[i]!;
    out.push(at);
    at += roadW;
  }
  return out;
}

interface Fixed {
  pos: number;
  width: number;
  arterial: boolean;
}

/** 고정된 줄(대로·하천) 사이를 보조도로로 채운다 */
function placeLines(rand: Rand, lo: number, hi: number, fixed: readonly Fixed[], range: readonly [number, number]): Fixed[] {
  const out: Fixed[] = [];
  let start = lo;
  for (const f of [...fixed].sort((a, b) => a.pos - b.pos)) {
    for (const p of splitSpan(rand, start, f.pos - 1, STREET_WIDTH, range[0], range[1])) out.push({ pos: p, width: STREET_WIDTH, arterial: false });
    out.push(f);
    start = f.pos + f.width;
  }
  for (const p of splitSpan(rand, start, hi, STREET_WIDTH, range[0], range[1])) out.push({ pos: p, width: STREET_WIDTH, arterial: false });
  return out.sort((a, b) => a.pos - b.pos);
}

/** 땅이 있는 범위 */
function landBounds(mask: TerrainMask): { x0: number; x1: number; y0: number; y1: number } {
  let x0 = Infinity;
  let x1 = -1;
  let y0 = Infinity;
  let y1 = -1;
  mask.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== '.') continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  });
  return { x0, x1, y0, y1 };
}

/** 줄을 따라 땅(다리는 물도)인 구간만 사각형으로 */
function clipLine(mask: TerrainMask, line: RoadLine, cut: ReadonlyArray<Span>): TileRect[] {
  const h = mask.length;
  const w = mask[0]!.length;
  const length = line.axis === 'vertical' ? h : w;
  const ok = (t: number) => {
    if (cut.some((c) => t >= c.start && t <= c.end)) return false;
    for (let k = 0; k < line.width; k++) {
      const [x, y] = line.axis === 'vertical' ? [line.pos + k, t] : [t, line.pos + k];
      const code = mask[y]?.[x];
      if (code === '.') continue;
      if (line.bridge && code === '~') continue;
      return false;
    }
    return true;
  };
  const rects: TileRect[] = [];
  let runStart = -1;
  for (let t = 1; t <= length - 1; t++) {
    const inside = t < length - 1 && ok(t);
    if (inside && runStart < 0) runStart = t;
    if (!inside && runStart >= 0) {
      const len = t - runStart;
      if (len >= MIN_ROAD_RUN) {
        rects.push(
          line.axis === 'vertical'
            ? { tileX: line.pos, tileY: runStart, widthTiles: line.width, heightTiles: len }
            : { tileX: runStart, tileY: line.pos, widthTiles: len, heightTiles: line.width },
        );
      }
      runStart = -1;
    }
  }
  return rects;
}

/** 줄 사이 구간 (양 끝은 땅 끝까지) */
function spansBetween(lines: readonly Fixed[], lo: number, hi: number): Span[] {
  const spans: Span[] = [];
  let start = lo;
  for (const l of lines) {
    spans.push({ start, end: l.pos - 1 });
    start = l.pos + l.width;
  }
  spans.push({ start, end: hi });
  return spans.filter((s) => s.end >= s.start);
}

/**
 * 도로망: 대로 1~2개(가운데를 피해서) + 보조도로(블록 크기 불균일) → 땅에서만 그리고, 하천은 다리 줄만 건넌다.
 * 보조도로 몇 구간은 없애 이웃 블록을 합친다 (큰 블록)
 */
export function buildRoadNetwork(terrain: Terrain, preset: RegionPreset, seed: number): RoadNetwork {
  const rand = mulberry32(seed ^ 0x5eed);
  const { mask, river } = terrain;
  const h = mask.length;
  const w = mask[0]!.length;
  const b = landBounds(mask);

  const fixedV: Fixed[] = preset.arterials
    .filter((a) => a.axis === 'vertical')
    .map((a) => ({ pos: Math.round(a.at * w), width: ARTERIAL_WIDTH, arterial: true }));
  const fixedH: Fixed[] = preset.arterials
    .filter((a) => a.axis === 'horizontal')
    .map((a) => ({ pos: Math.round(a.at * h), width: ARTERIAL_WIDTH, arterial: true }));
  // 하천은 가로 도로를 낼 수 없는 고정 띠 (도로 아님)
  const riverBand: Fixed | null = river ? { pos: river.top, width: river.bottom - river.top + 1, arterial: false } : null;

  const vertical = placeLines(rand, b.x0 + 1, b.x1 - 1, fixedV, preset.blockW);
  const horizontalAll = placeLines(rand, b.y0 + 1, b.y1 - 1, riverBand ? [...fixedH, riverBand] : fixedH, preset.blockH);
  const horizontal = horizontalAll.filter((l) => l !== riverBand);

  // 다리: 대로 먼저, 모자라면 가운데에 가까운 보조도로
  const bridgeCount = preset.river?.bridges ?? 0;
  const bridgeOrder = [...vertical].sort((a, c) => Number(c.arterial) - Number(a.arterial) || Math.abs(a.pos - w / 2) - Math.abs(c.pos - w / 2));
  const bridges = new Set(bridgeOrder.slice(0, bridgeCount));

  const lines: RoadLine[] = [
    ...vertical.map((l) => ({ axis: 'vertical' as const, ...l, bridge: bridges.has(l) })),
    ...horizontal.map((l) => ({ axis: 'horizontal' as const, ...l, bridge: false })),
  ];

  const columns = spansBetween(vertical, b.x0, b.x1);
  const rows = spansBetween(horizontalAll, b.y0, b.y1);

  // 블록 합치기: 보조도로의 한 구간(두 블록 사이)을 없앤다. 대로·다리는 그대로
  const merged = new Set<string>();
  const cuts = new Map<RoadLine, Span[]>();
  const vLines = lines.filter((l) => l.axis === 'vertical');
  const hLines = lines.filter((l) => l.axis === 'horizontal');
  vLines.forEach((line, i) => {
    if (line.arterial || line.bridge) return;
    rows.forEach((row, r) => {
      if (rand() >= preset.merge) return;
      // 세로 도로 i는 열 i와 i+1 사이
      merged.add(`${i},${r}|${i + 1},${r}`);
      cuts.set(line, [...(cuts.get(line) ?? []), row]);
    });
  });
  hLines.forEach((line) => {
    if (line.arterial) return;
    const r = rows.findIndex((s) => s.end + 1 === line.pos);
    if (r < 0) return;
    columns.forEach((col, c) => {
      // 이미 가로로 합친 칸은 세로로 합치지 않는다 (블록은 사각형만)
      const touched = [...merged].some((m) => m.includes(`${c},${r}`) || m.includes(`${c},${r + 1}`));
      if (touched || rand() >= preset.merge / 2) return;
      merged.add(`${c},${r}|${c},${r + 1}`);
      cuts.set(line, [...(cuts.get(line) ?? []), col]);
    });
  });

  const roads = lines.flatMap((line) => clipLine(mask, line, cuts.get(line) ?? []));
  return { lines, roads, columns, rows, merged };
}

/** 칸 (c, r) 쌍이 합쳐졌는지 */
export function isMerged(network: Pick<RoadNetwork, 'merged'>, a: readonly [number, number], b: readonly [number, number]): boolean {
  return network.merged.has(`${a[0]},${a[1]}|${b[0]},${b[1]}`) || network.merged.has(`${b[0]},${b[1]}|${a[0]},${a[1]}`);
}

