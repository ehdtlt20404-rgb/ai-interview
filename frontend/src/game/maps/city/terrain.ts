import type { BlockingTerrain, RegionPreset, TerrainSide } from './presets';
import { mulberry32, valueNoise1D, type Rand } from './random';

/**
 * 지형 칸 (문자 한 개로 저장 → 레이아웃을 그대로 비교·직렬화할 수 있다)
 * '.' 땅(길·건물) / '~' 물 / 'T' 숲 / '^' 언덕 / 's' 해변(걸을 수 있음)
 */
export type TerrainCode = '.' | '~' | 'T' | '^' | 's';

export const TERRAIN_CODE: Record<BlockingTerrain | 'land' | 'beach', TerrainCode> = {
  land: '.',
  water: '~',
  forest: 'T',
  hill: '^',
  beach: 's',
};

/** 지형 마스크: 행 문자열 배열 (rows[y][x]) */
export type TerrainMask = readonly string[];

/** 걸을 수 없는 지형 (맵 밖) */
export function isBlockingTerrain(code: string | undefined): boolean {
  return code === '~' || code === 'T' || code === '^';
}

/** 도로·건물을 놓을 수 있는 땅 */
export function isLand(mask: TerrainMask, x: number, y: number): boolean {
  return mask[y]?.[x] === '.';
}

/** 하천 세로 범위 (도로 배치에서 장애물로 쓴다) */
export interface RiverBand {
  /** x마다 물 칸 [위, 아래] (포함) */
  rows: ReadonlyArray<readonly [number, number]>;
  top: number;
  bottom: number;
}

export interface Terrain {
  mask: TerrainMask;
  river: RiverBand | null;
}

function sideDepths(rand: Rand, side: TerrainSide, length: number): number[] {
  return valueNoise1D(rand, length, 7).map((n) => Math.round(side.min + n * (side.max - side.min)));
}

/**
 * 프리셋 → 지형 마스크. 네 변에서 노이즈 깊이로 물·숲·언덕이 들어오고(직사각형으로 안 보이게),
 * 하천·호수·언덕 덩어리를 얹는다. 맨 바깥 줄은 항상 막히는 지형
 */
export function buildTerrainMask(preset: RegionPreset, seed: number, width: number, height: number): Terrain {
  const rand = mulberry32(seed ^ 0x7e11a1);
  const grid: TerrainCode[][] = Array.from({ length: height }, () => new Array<TerrainCode>(width).fill('.'));
  const set = (x: number, y: number, code: TerrainCode) => {
    if (x >= 0 && y >= 0 && x < width && y < height) grid[y]![x] = code;
  };

  // 변마다 띠 (해변은 물 띠 바로 안쪽)
  const sides = preset.sides;
  const bands: Array<{ side: TerrainSide; depths: number[]; at: (t: number, d: number) => readonly [number, number] }> = [
    { side: sides.top, depths: sideDepths(rand, sides.top, width), at: (t, d) => [t, d] },
    { side: sides.bottom, depths: sideDepths(rand, sides.bottom, width), at: (t, d) => [t, height - 1 - d] },
    { side: sides.left, depths: sideDepths(rand, sides.left, height), at: (t, d) => [d, t] },
    { side: sides.right, depths: sideDepths(rand, sides.right, height), at: (t, d) => [width - 1 - d, t] },
  ];
  // 해변을 먼저 깔고, 물·숲·언덕이 덮는다 (모서리에서 다른 변 띠가 해변을 덮어도 된다)
  for (const { side, depths, at } of bands) {
    if (!side.beach) continue;
    depths.forEach((depth, t) => {
      for (let d = depth; d < depth + side.beach!; d++) {
        const [x, y] = at(t, d);
        if (grid[y]?.[x] === '.') set(x, y, 's');
      }
    });
  }
  for (const { side, depths, at } of bands) {
    depths.forEach((depth, t) => {
      for (let d = 0; d < Math.max(1, depth); d++) {
        const [x, y] = at(t, d);
        set(x, y, TERRAIN_CODE[side.kind]);
      }
    });
  }

  // 지형 덩어리 (호수·언덕·숲)
  for (const blob of preset.blobs ?? []) {
    const cx = blob.cx * width;
    const cy = blob.cy * height;
    const wobble = valueNoise1D(rand, 64, 8);
    for (let y = Math.floor(cy - blob.ry - 2); y <= cy + blob.ry + 2; y++) {
      for (let x = Math.floor(cx - blob.rx - 2); x <= cx + blob.rx + 2; x++) {
        const dx = (x + 0.5 - cx) / blob.rx;
        const dy = (y + 0.5 - cy) / blob.ry;
        const angle = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 63);
        if (dx * dx + dy * dy <= 0.75 + wobble[angle]! * 0.45) set(x, y, TERRAIN_CODE[blob.kind]);
      }
    }
  }

  // 하천: 가로로 굽이치는 물길
  let river: RiverBand | null = null;
  if (preset.river) {
    const { at, width: w, meander } = preset.river;
    const curve = valueNoise1D(rand, width, 16);
    const rows = curve.map((n) => {
      const top = Math.round(at * height + (n - 0.5) * 2 * meander - w / 2);
      return [top, top + w - 1] as const;
    });
    rows.forEach(([top, bottom], x) => {
      for (let y = top; y <= bottom; y++) set(x, y, '~');
    });
    river = { rows, top: Math.min(...rows.map((r) => r[0])), bottom: Math.max(...rows.map((r) => r[1])) };
  }

  // 맨 바깥 줄은 막힘 (해변이 맵 끝에 닿지 않게)
  for (let x = 0; x < width; x++) {
    if (!isBlockingTerrain(grid[0]![x])) grid[0]![x] = TERRAIN_CODE[sides.top.kind];
    if (!isBlockingTerrain(grid[height - 1]![x])) grid[height - 1]![x] = TERRAIN_CODE[sides.bottom.kind];
  }
  for (let y = 0; y < height; y++) {
    if (!isBlockingTerrain(grid[y]![0])) grid[y]![0] = TERRAIN_CODE[sides.left.kind];
    if (!isBlockingTerrain(grid[y]![width - 1])) grid[y]![width - 1] = TERRAIN_CODE[sides.right.kind];
  }
  return { mask: grid.map((row) => row.join('')), river };
}

/** 바깥 줄(맨 위·아래 행, 맨 왼·오른 열에서 안쪽 depth칸) 중 땅이 아닌 칸 비율 */
export function edgeTerrainRatio(mask: TerrainMask, depth: number): number {
  const h = mask.length;
  const w = mask[0]!.length;
  let total = 0;
  let terrain = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const edge = x < depth || y < depth || x >= w - depth || y >= h - depth;
      if (!edge) continue;
      total++;
      if (mask[y]![x] !== '.') terrain++;
    }
  }
  return terrain / total;
}
