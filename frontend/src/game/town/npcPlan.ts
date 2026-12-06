import { fnv1a } from '../../lib/hash';
import { randomAppearanceV2, type CharacterAppearanceV2 } from '../character/limezu/appearanceV2';
import { layerIds } from '../character/limezu/appearanceV2';
import { LZ_ACCESSORIES } from '../character/limezu/manifest';
import type { NpcRoute, TownLayout } from '../maps/townLayout';

/** 지역당 NPC 최대 수 */
export const MAX_NPCS = 20;

export interface PlannedNpc {
  route: NpcRoute;
  /** 시작 웨이포인트 index */
  start: number;
  look: CharacterAppearanceV2;
}

/** 시드 고정 난수 (mulberry32) */
export function seededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** NPC에 다는 액세서리: 모자·백팩은 길에서 어색하지 않아 포함, 마스크·수염 포함 (모두 manifest) */
const NPC_ACCESSORIES = LZ_ACCESSORIES;

/**
 * 마을 NPC 배치: 길마다 walkers명을 길 순서대로 돌아가며 최대 20명, 외형은 지역 id 시드로 결정적
 * (같은 지역이면 새로고침해도 같은 사람들). 같은 지역 안에서 외형이 겹치지 않게 다시 뽑는다
 */
export function planTownNpcs(layout: Pick<TownLayout, 'regionId' | 'npcRoutes'>): PlannedNpc[] {
  const slots: Array<{ route: NpcRoute; w: number }> = [];
  const maxWalkers = Math.max(0, ...layout.npcRoutes.map((r) => r.walkers));
  // 길을 돌아가며 한 명씩: 20명 제한에 걸려도 여러 길에 고르게
  for (let w = 0; w < maxWalkers && slots.length < MAX_NPCS; w++) {
    for (const route of layout.npcRoutes) {
      if (w < route.walkers && slots.length < MAX_NPCS) slots.push({ route, w });
    }
  }
  const rng = seededRandom(fnv1a(`npc|${layout.regionId}`));
  const used = new Set<string>();
  return slots.map(({ route, w }, i) => {
    let look = randomAppearanceV2(`npc-${i + 1}`, rng, { accessories: NPC_ACCESSORIES, accessoryChance: 0.3 });
    for (let tries = 0; tries < 10 && used.has(layerIds(look).join('|')); tries++) {
      look = randomAppearanceV2(`npc-${i + 1}`, rng, { accessories: NPC_ACCESSORIES, accessoryChance: 0.3 });
    }
    used.add(layerIds(look).join('|'));
    return { route, start: Math.floor((w * route.points.length) / route.walkers), look };
  });
}

/** 플레이어 + NPC가 쓰는 부품 id (BootScene preload용) */
export function townPartIds(player: CharacterAppearanceV2, npcs: readonly PlannedNpc[]): string[] {
  return [...new Set([player, ...npcs.map((n) => n.look)].flatMap(layerIds))];
}
