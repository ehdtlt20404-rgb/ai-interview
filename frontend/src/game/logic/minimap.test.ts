import { describe, expect, it } from 'vitest';

import { MAP_HEIGHT, MAP_WIDTH, TILE } from '../config/world';
import { districtByKey } from '../maps/districts';
import { BLOCK_HOLD_MS, BLOCK_REPEAT_MS, blockingKind, initialBlockState, pressedDirs, stepBlocked } from './blockedFeedback';
import { districtSummary, minimapHoverAt, minimapToWorld } from './minimap';

const SIZE = { width: 192, height: 132 }; // 96×66 타일 × 2px

describe('minimap', () => {
  it('minimapToWorldMapsCorners', () => {
    expect(minimapToWorld(0, 0, SIZE)).toEqual({ x: 0, y: 0 });
    // 오른쪽 아래 끝은 맵 안 마지막 px
    expect(minimapToWorld(SIZE.width, SIZE.height, SIZE)).toEqual({ x: MAP_WIDTH - 1, y: MAP_HEIGHT - 1 });
    expect(minimapToWorld(SIZE.width / 2, SIZE.height / 2, SIZE)).toEqual({ x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 });
    // 미니맵 크기가 달라도(좁은 화면 150px) 비율로 같은 자리
    expect(minimapToWorld(75, 0, { width: 150, height: 103.125 })).toEqual({ x: MAP_WIDTH / 2, y: 0 });
    // 밖은 가장자리로
    expect(minimapToWorld(-10, 9999, SIZE)).toEqual({ x: 0, y: MAP_HEIGHT - 1 });
    // 미니맵 1px = 타일 반 칸
    expect(minimapToWorld(2, 2, SIZE)).toEqual({ x: TILE, y: TILE });
  });

  it('summarizesDistrictCompaniesByTier', () => {
    expect(districtSummary(districtByKey('DATA_AI'))).toMatchObject({
      title: '데이터·AI 지구',
      field: '데이터·AI',
      total: 3,
      countText: '중소 1 · 중견 1 · 대기업 1',
    });
    expect(districtSummary(districtByKey('STARTUP_SI')).countText).toBe('스타트업 3 · SI 2');
    expect(districtSummary(districtByKey('PLAZA'))).toMatchObject({ field: '광장', total: 0, countText: '회사 없음' });
    // 대로 위
    const road = districtByKey('PLAZA').rect;
    expect(minimapHoverAt((road.tileX - 2) * 2 + 1, (road.tileY + 5) * 2 + 1, SIZE).kind).toBe('road');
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
