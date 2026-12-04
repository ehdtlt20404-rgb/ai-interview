import { describe, expect, it } from 'vitest';

import { MAP_HEIGHT, MAP_WIDTH, TILE } from '../config/world';
import { companiesIn } from '../../test/companies';
import { layoutOf } from '../../test/regionLayouts';
import { BLOCK_HOLD_MS, BLOCK_REPEAT_MS, blockingKind, initialBlockState, pressedDirs, stepBlocked } from './blockedFeedback';
import { districtSummary, minimapHoverAt, minimapToWorld } from './minimap';

const SIZE = { width: 256, height: 156 }; // 128×78 타일 × 2px
const LAYOUT = layoutOf('pangyo');
const block = (label: string) => LAYOUT.districts.find((d) => d.label === label)!;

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

  it('summarizesDistrictCompaniesByTier', () => {
    // 블록마다: 블록 이름 · 분야 · 규모별 수 (건물 = 그 지역 회사)
    const companies = companiesIn('pangyo');
    for (const d of LAYOUT.districts.filter((x) => x.kind === 'company')) {
      const s = districtSummary(d, LAYOUT.buildings);
      const ids = LAYOUT.buildings.filter((b) => b.district === d.key).map((b) => b.companyId);
      expect(s.title).toBe(d.label);
      expect(s.field).toBe(companies.find((c) => c.id === ids[0])!.domainLabel);
      expect(s.total).toBe(ids.length);
      expect(s.countText).toMatch(/^(스타트업|중소|SI|중견|대기업) \d/);
    }
    expect(districtSummary(block('게임 1지구'), LAYOUT.buildings).field).toBe('게임');
    const plaza = LAYOUT.districts.find((d) => d.kind === 'plaza')!;
    const park = LAYOUT.districts.find((d) => d.kind === 'park')!;
    expect(districtSummary(plaza, LAYOUT.buildings)).toMatchObject({ field: '광장', total: 0, countText: '회사 없음' });
    expect(districtSummary(park, LAYOUT.buildings)).toMatchObject({ field: '공원', total: 0 });
    // 대로 위
    const road = LAYOUT.roads[0]!;
    expect(minimapHoverAt((road.tileX + 1) * 2 + 1, (road.tileY + 5) * 2 + 1, SIZE, LAYOUT).kind).toBe('road');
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
