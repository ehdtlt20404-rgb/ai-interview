import { describe, expect, it } from 'vitest';

import { isNearView } from './npcCulling';

describe('npcCulling', () => {
  it('updatesNpcOnlyWithinOneScreenOfCamera', () => {
    const view = { x: 1000, y: 800, width: 1280, height: 744 };
    // 화면 안, 화면 1장 거리 안
    expect(isNearView(1500, 1000, view)).toBe(true);
    expect(isNearView(1000 - 1280, 800 - 744, view)).toBe(true);
    expect(isNearView(1000 + 1280 * 2, 800 + 744 * 2, view)).toBe(true);
    // 그 밖은 멈춘다
    expect(isNearView(1000 - 1281, 1000, view)).toBe(false);
    expect(isNearView(1500, 800 + 744 * 2 + 1, view)).toBe(false);
    // 여유 0이면 화면 안만
    expect(isNearView(999, 1000, view, 0)).toBe(false);
  });
});
