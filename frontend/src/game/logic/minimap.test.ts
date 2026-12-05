import { describe, expect, it } from 'vitest';

import { MAP_HEIGHT, MAP_WIDTH, TILE } from '../config/world';
import { companiesIn } from '../../test/companies';
import { layoutOf } from '../../test/regionLayouts';
import { BLOCK_HOLD_MS, BLOCK_REPEAT_MS, blockingKind, initialBlockState, pressedDirs, stepBlocked } from './blockedFeedback';
import { minimapHoverAt, minimapToWorld, terrainRuns } from './minimap';

const SIZE = { width: 256, height: 156 }; // 128×78 타일 × 2px
const LAYOUT = layoutOf('pangyo');

describe('minimap', () => {
  it('minimapToWorldMapsCorners', () => {
    expect(minimapToWorld(0, 0, SIZE)).toEqual({ x: 0, y: 0 });
    // 오른쪽 아래 끝은 맵 안 마지막 px
    expect(minimapToWorld(SIZE.width, SIZE.height, SIZE)).toEqual({ x: MAP_WIDTH - 1, y: MAP_HEIGHT - 1 });
    expect(minimapToWorld(SIZE.width / 2, SIZE.height / 2, SIZE)).toEqual({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
    // 미니맵 크기가 달라도(좁은 화면 150px) 비율로 같은 자리
    expect(minimapToWorld(75, 0, { width: 150, height: 91.40625 })).toEqual({ x: MAP_WIDTH / 2, y: 0 });
    // 밖은 가장자리로
    expect(minimapToWorld(-10, 9999, SIZE)).toEqual({ x: 0, y: MAP_HEIGHT - 1 });
    // 미니맵 1px = 타일 반 칸
    expect(minimapToWorld(2, 2, SIZE)).toEqual({ x: TILE, y: TILE });
  });

  it('summarizesNeighborhoodCompaniesByTier', () => {
    // 회사 건물 바로 앞(문 앞 인도)에 마우스 → 그 회사 동네: 이름 · 분야 · 규모별 수
    const companies = companiesIn('pangyo');
    for (const n of LAYOUT.neighborhoods) {
      const b = LAYOUT.buildings.find((x) => x.companyId === n.companyIds[0])!;
      const px = (b.tileX + 0.5) * 2;
      const py = (b.tileY + b.heightTiles + 0.5) * 2;
      const hover = minimapHoverAt(px, py, SIZE, LAYOUT);
      expect(hover.kind, n.label).toBe('neighborhood');
      if (hover.kind !== 'neighborhood') continue;
      expect(hover.summary.title).toBe(n.label);
      expect(hover.summary.field).toBe(companies.find((c) => c.id === n.companyIds[0])!.domainLabel);
      expect(hover.summary.total).toBe(n.companyIds.length);
      expect(hover.summary.countText).toMatch(/^(스타트업|중소|SI|중견|대기업) \d/);
    }
    // 광장
    const p = LAYOUT.plaza;
    const plaza = minimapHoverAt((p.tileX + 1) * 2, (p.tileY + 1) * 2, SIZE, LAYOUT);
    expect(plaza).toMatchObject({ kind: 'neighborhood', summary: { title: '중앙 광장', field: '광장', total: 0, countText: '회사 없음' } });
    // 회사에서 먼 곳(숲)은 길
    expect(minimapHoverAt(1, 1, SIZE, LAYOUT).kind).toBe('road');
  });

  it('terrainRunsCoverEveryNonLandTile', () => {
    const runs = terrainRuns(LAYOUT.terrain);
    const covered = runs.reduce((acc, r) => acc + r.width, 0);
    const blocked = LAYOUT.terrain.join('').replace(/\./g, '').length;
    expect(covered).toBe(blocked);
    expect(runs.every((r) => LAYOUT.terrain[r.y]!.slice(r.x, r.x + r.width) === r.code.repeat(r.width))).toBe(true);
  });

  it('firesBlockedFeedbackAfterHoldingIntoWall', () => {
    const blockedLeft = { up: false, down: false, left: true, right: false };
    const free = { up: false, down: false, left: false, right: false };
    let s = initialBlockState();
    let fired = 0;
    // 막힘이 한 프레임씩 꺼져도(축 0 처리) 계속 밀고 있으면 이어서 센다
    for (let t = 0; t < BLOCK_HOLD_MS - 16; t += 16) {
      const r = stepBlocked(s, pressedDirs(-1, 0), (t / 16) % 2 === 0 ? blockedLeft : free, 16);
      s = r.state;
      fired += r.fire ? 1 : 0;
    }
    expect(fired).toBe(0);
    for (let t = 0; t < 48; t += 16) {
      const r = stepBlocked(s, pressedDirs(-1, 0), blockedLeft, 16);
      s = r.state;
      fired += r.fire ? 1 : 0;
    }
    expect(fired).toBe(1);
    expect(s.dir).toBe('left');
    // 계속 밀면 BLOCK_REPEAT_MS 뒤 다시, 손을 떼면 초기화
    for (let t = 0; t < BLOCK_REPEAT_MS; t += 16) {
      const r = stepBlocked(s, ['left'], blockedLeft, 16);
      s = r.state;
      fired += r.fire ? 1 : 0;
    }
    expect(fired).toBe(2);
    s = stepBlocked(s, [], free, 16).state;
    expect(s.dir).toBeNull();
    // 무엇에 막혔는지: 왼쪽 2px 앞 박스 종류, 없으면 world
    const foot = { x: 100, y: 100, w: 30, h: 18 };
    expect(blockingKind(foot, 'left', [{ x: 60, y: 90, w: 41, h: 40, kind: 'fence' }])).toBe('fence');
    expect(blockingKind(foot, 'right', [{ x: 60, y: 90, w: 41, h: 40, kind: 'fence' }])).toBe('world');
  });
});
