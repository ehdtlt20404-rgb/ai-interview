import { describe, expect, it } from 'vitest';

import { LAYOUTS, layoutOf } from '../../test/regionLayouts';
import { isValidAppearanceV2, layerIds } from '../character/limezu/appearanceV2';
import { lzPart } from '../character/limezu/manifest';
import { MAX_NPCS, planTownNpcs, townPartIds } from './npcPlan';

const lookKeys = (id: string) => planTownNpcs(layoutOf(id)).map((n) => layerIds(n.look).join('|'));

describe('town NPC plan', () => {
  it('npcGenerationDeterministicPerRegion', () => {
    for (const { id, layout } of LAYOUTS) {
      const a = planTownNpcs(layout);
      const b = planTownNpcs(layout);
      // 같은 지역이면 항상 같은 사람들 (외형·길·시작 위치)
      expect(b).toEqual(a);
      const walkers = layout.npcRoutes.reduce((s, r) => s + r.walkers, 0);
      expect(a.length, id).toBe(Math.min(MAX_NPCS, walkers));
      expect(a.length, id).toBeGreaterThan(0);
      for (const n of a) {
        expect(isValidAppearanceV2(n.look), JSON.stringify(n.look)).toBe(true);
        expect(lzPart(n.look.body)!.tags).toContain('realistic');
        expect(n.start).toBeGreaterThanOrEqual(0);
        expect(n.start).toBeLessThan(n.route.points.length);
      }
      // 한 지역 안에서 외형이 겹치지 않는다
      const keys = a.map((n) => layerIds(n.look).join('|'));
      expect(new Set(keys).size, id).toBe(keys.length);
    }
    // 지역마다 다른 사람들
    expect(lookKeys('pangyo')).not.toEqual(lookKeys('busan'));
  });

  it('capsAtTwentyAcrossRoutes', () => {
    const base = layoutOf('pangyo');
    const route = base.npcRoutes[0]!;
    const many = { regionId: 'pangyo', npcRoutes: [route, route, route].map((r) => ({ ...r, walkers: 15 })) };
    const plan = planTownNpcs(many);
    expect(plan).toHaveLength(MAX_NPCS);
    // 길마다 고르게 (7·7·6)
    const perRoute = many.npcRoutes.map((r) => plan.filter((p) => p.route === r).length);
    expect(perRoute).toEqual([7, 7, 6]);
  });

  it('collectsPartIdsForPreload', () => {
    const plan = planTownNpcs(layoutOf('guro'));
    const player = plan[0]!.look;
    const ids = townPartIds(player, plan);
    expect(new Set(ids).size).toBe(ids.length);
    for (const n of plan) for (const id of layerIds(n.look)) expect(ids).toContain(id);
  });
});
