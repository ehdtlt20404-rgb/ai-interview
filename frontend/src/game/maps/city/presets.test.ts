import { describe, expect, it } from 'vitest';

import { layoutOf } from '../../../test/regionLayouts';
import type { TownLayout } from '../townLayout';
import { DEFAULT_PRESET, REGION_PRESETS, presetFor } from './presets';

const W = 128;
const H = 78;

/** 맵 한 변 바깥 depth칸 중 code 비율 */
function sideRatio(l: TownLayout, code: string, side: 'top' | 'bottom' | 'left' | 'right', depth = 4): number {
  let n = 0;
  let total = 0;
  l.terrain.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const on = side === 'top' ? y < depth : side === 'bottom' ? y >= H - depth : side === 'left' ? x < depth : x >= W - depth;
      if (!on) return;
      total++;
      if (c === code) n++;
    }),
  );
  return n / total;
}

/** 안쪽(가장자리 띠 제외)에 있는 code 칸 수 */
function innerCount(l: TownLayout, code: string): number {
  let n = 0;
  l.terrain.forEach((row, y) => [...row].forEach((c, x) => (c === code && x > 15 && x < W - 16 && y > 12 && y < H - 13 ? n++ : 0)));
  return n;
}

const touchesWater = (l: TownLayout, r: TownLayout['roads'][number]) => {
  for (let y = r.tileY; y < r.tileY + r.heightTiles; y++) for (let x = r.tileX; x < r.tileX + r.widthTiles; x++) if (l.terrain[y]![x] === '~') return true;
  return false;
};
const arterials = (l: TownLayout) => l.roads.filter((r) => Math.min(r.widthTiles, r.heightTiles) === 4);

describe('지역 프리셋 지형', () => {
  it('everyRegionHasOwnPreset', () => {
    for (const id of ['pangyo', 'gangnam', 'guro', 'yeouido', 'giheung', 'daedeok', 'busan']) {
      expect(presetFor(id), id).toBe(REGION_PRESETS[id]);
      expect(presetFor(id).arterials.length, id).toBeGreaterThanOrEqual(1);
      expect(presetFor(id).arterials.length, id).toBeLessThanOrEqual(2);
    }
    expect(presetFor('no-such-region')).toBe(DEFAULT_PRESET);
  });

  it('yeouidoIsIslandSurroundedByRiver', () => {
    const l = layoutOf('yeouido');
    for (const side of ['top', 'bottom', 'left', 'right'] as const) expect(sideRatio(l, '~', side), side).toBeGreaterThanOrEqual(0.95);
  });

  it('busanHasSouthAndEastCoastWithBeach', () => {
    const l = layoutOf('busan');
    expect(sideRatio(l, '~', 'bottom')).toBeGreaterThanOrEqual(0.9);
    expect(sideRatio(l, '~', 'right')).toBeGreaterThanOrEqual(0.9);
    expect(sideRatio(l, '~', 'top')).toBeLessThan(0.2);
    expect(l.terrain.join('').split('s').length - 1).toBeGreaterThan(150);
  });

  it('pangyoHasCentralRiverWithTwoBridges', () => {
    const l = layoutOf('pangyo');
    // 가운데 줄 근처를 하천이 가로지른다: 맵 폭 대부분의 열에 물이 있다
    const cols = [...Array(W).keys()].filter((x) => l.terrain.slice(30, 48).some((row) => row[x] === '~'));
    expect(cols.length).toBeGreaterThan(W * 0.8);
    // 하천을 건너는 도로(다리)는 2개, 세로
    const bridges = l.roads.filter((r) => touchesWater(l, r));
    expect(bridges).toHaveLength(2);
    expect(bridges.every((r) => r.heightTiles > r.widthTiles)).toBe(true);
  });

  it('daedeokHasNorthForestAndHills', () => {
    const l = layoutOf('daedeok');
    const depth = [...Array(W).keys()].map((x) => {
      let d = 0;
      while (l.terrain[d]?.[x] === 'T') d++;
      return d;
    });
    expect(depth.reduce((a, b) => a + b, 0) / W).toBeGreaterThanOrEqual(8);
    expect(innerCount(l, '^')).toBeGreaterThan(20);
  });

  it('giheungHasIndustrialLotsAndReservoir', () => {
    const l = layoutOf('giheung');
    expect(innerCount(l, '~')).toBeGreaterThan(80);
    // 일반 건물이 25% 이하로 줄어 공장 수도 줄었다 (그래도 일반 건물의 3분의 1 이상)
    expect(l.fillers.filter((f) => f.kind === 'factory').length).toBeGreaterThanOrEqual(l.fillers.length / 3);
    // 큰 공장 필지: 블록이 다른 지역보다 넓다
    const avgW = (x: TownLayout) => x.blocks.reduce((a, b) => a + b.widthTiles, 0) / x.blocks.length;
    for (const other of ['pangyo', 'gangnam', 'guro', 'daedeok']) expect(avgW(l), other).toBeGreaterThan(avgW(layoutOf(other)));
  });

  it('gangnamHasOneBigArterialAndGuroHasSmallestBlocks', () => {
    const gangnam = layoutOf('gangnam');
    expect(arterials(gangnam)).toHaveLength(1);
    expect(arterials(gangnam)[0]!.heightTiles).toBeGreaterThan(50);
    // 구로·가산: 블록이 가장 작고 많다
    const guro = layoutOf('guro');
    for (const other of ['pangyo', 'gangnam', 'yeouido', 'giheung', 'daedeok', 'busan']) {
      expect(guro.blocks.length, other).toBeGreaterThan(layoutOf(other).blocks.length);
    }
  });

  it('regionOutlinesDiffer', () => {
    const ids = ['pangyo', 'gangnam', 'guro', 'yeouido', 'giheung', 'daedeok', 'busan'];
    const outline = (id: string) => layoutOf(id).terrain.map((row) => row.replace(/[^.]/g, '#')).join('|');
    expect(new Set(ids.map(outline)).size).toBe(ids.length);
  });
});
